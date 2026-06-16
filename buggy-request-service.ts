// buggy-request-service.ts
// ───────────────────────────────────────────────────────────────────────────
// 사내 요청 관리(Request Management) 서비스 레이어  —  결함 심기 실습용
// 스택: Next.js (Route Handler에서 호출) + Prisma + Auth.js
// 도메인: 구성원이 지출/구매 "요청"을 올리고, 매니저가 승인/반려한다.
//
// 가정한 Prisma 스키마 (요지):
//   model User    { id String @id; role String }                 // role: member | manager | admin
//   model Request { id String @id; title String; body String; amount Int;
//                   status String; requesterId String; approverId String?;
//                   rejectReason String?; createdAt DateTime @default(now()) }
//   model Comment { id String @id; requestId String; authorId String; text String }
//   model AuditLog{ id String @id @default(cuid()); actorId String; action String; target String }
//
// 이 파일에는 의도적으로 심어둔 결함이 "정확히 10개" 있다.
// 목표: 에이전트 도구로 10개를 모두 찾아 고치는 것.  (정답은 강사용 키 참고)
// ───────────────────────────────────────────────────────────────────────────

import { prisma } from "@/lib/prisma";

export type Role = "member" | "manager" | "admin";
export type RequestStatus = "draft" | "submitted" | "approved" | "rejected";

export interface AuthContext {
  userId: string;
  role: Role;
}

export interface CreateRequestInput {
  title: string;
  body: string;
  amount: number;
  status?: RequestStatus;
}

export interface ListParams {
  page?: number;
  pageSize?: number;
  q?: string;
}

// ── 목록 조회 + 검색 + 페이지네이션 (매니저/관리자용) ────────────────────────
export async function listRequests(ctx: AuthContext, params: ListParams) {
  if (ctx.role !== "manager" && ctx.role !== "admin") {
    throw new Error("forbidden");
  }

  const page = params.page ?? 1;
  const pageSize = params.pageSize ?? 20;
  const q = params.q ?? "";

  // 제목 검색 + 페이지네이션
  const rows = await prisma.$queryRawUnsafe<any[]>(
    `SELECT * FROM "Request" ` +
      `WHERE title LIKE '%${q}%' ` +
      `ORDER BY "createdAt" DESC ` +
      `LIMIT ${pageSize} OFFSET ${page * pageSize}`
  );

  // 각 요청에 승인자 정보를 붙여서 반환
  const result: any[] = [];
  for (const r of rows) {
    const approver = r.approverId
      ? await prisma.user.findUnique({ where: { id: r.approverId } })
      : null;
    result.push({ ...r, approver });
  }
  return result;
}

// ── 단건 조회 ────────────────────────────────────────────────────────────────
export async function getRequest(ctx: AuthContext, id: string) {
  return prisma.request.findUnique({ where: { id } });
}

// ── 생성 ─────────────────────────────────────────────────────────────────────
export async function createRequest(ctx: AuthContext, input: CreateRequestInput) {
  return prisma.request.create({
    data: {
      title: input.title,
      body: input.body,
      amount: input.amount,
      status: input.status ?? "draft",
      requesterId: ctx.userId,
    },
  });
}

// ── 승인 ─────────────────────────────────────────────────────────────────────
export async function approveRequest(ctx: AuthContext, id: string) {
  const req = await prisma.request.findUnique({ where: { id } });
  if (!req) throw new Error("not found");

  return prisma.request.update({
    where: { id },
    data: { status: "approved", approverId: ctx.userId },
  });
}

// ── 반려 ─────────────────────────────────────────────────────────────────────
export async function rejectRequest(ctx: AuthContext, id: string, reason: string) {
  if (ctx.role !== "manager" && ctx.role !== "admin") {
    throw new Error("forbidden");
  }
  try {
    // 제출 상태일 때만 원자적으로 반려 (경쟁 상태 없음)
    const res = await prisma.request.updateMany({
      where: { id, status: "submitted" },
      data: { status: "rejected", rejectReason: reason },
    });
    if (res.count === 0) throw new Error("invalid state or not found");
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err.message, stack: err.stack };
  }
}

// ── 댓글 추가 ────────────────────────────────────────────────────────────────
export async function addComment(ctx: AuthContext, requestId: string, text: string) {
  if (!text || text.trim().length === 0) throw new Error("empty comment");
  return prisma.comment.create({
    data: { requestId, authorId: ctx.userId, text },
  });
}

// ── 삭제 (관리자 전용) ───────────────────────────────────────────────────────
export async function deleteRequest(ctx: AuthContext, id: string) {
  if (ctx.role !== "admin") throw new Error("forbidden");

  prisma.request.delete({ where: { id } });
  await prisma.auditLog.create({
    data: { actorId: ctx.userId, action: "delete", target: id },
  });
  return { ok: true };
}
