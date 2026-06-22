# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 개요

이 저장소는 단일 TypeScript 서비스 파일 `buggy-request-service.ts`를 포함합니다. Prisma 기반 데이터베이스를 대상으로 요청(Request) 생성·목록조회·승인·반려·삭제 및 댓글 추가 기능을 구현한 서비스 레이어입니다. 파일명에 "buggy"가 붙어 있듯이, 분석 또는 학습 목적으로 의도적인 결함이 포함되어 있습니다.

## 기술 스택

- **언어:** TypeScript
- **ORM:** Prisma (`@/lib/prisma`에서 임포트 — Next.js 스타일 경로 별칭)
- **빌드/테스트 스크립트 없음** — 이 저장소에는 `package.json`이 없습니다. TypeScript 툴링은 이 파일을 소유하는 상위 프로젝트에서 실행하세요.

## 파일 내 알려진 버그

1. **SQL 인젝션** — `listRequests`에서 사용자 입력 `q`를 문자열 보간으로 `$queryRawUnsafe`에 직접 전달합니다. 파라미터화된 쿼리로 교체해야 합니다.
2. **페이지네이션 오프셋 오류** — `page`가 1부터 시작하는데 `OFFSET ${page * pageSize}`를 사용하여 첫 페이지를 건너뜁니다. `(page - 1) * pageSize`로 수정해야 합니다.
3. **N+1 쿼리** — `listRequests`에서 루프 안에서 승인자를 한 명씩 개별 조회합니다. Prisma의 `include` 또는 JOIN으로 한 번에 가져와야 합니다.
4. **누락된 `await`** — `deleteRequest`에서 `prisma.request.delete(...)`에 `await`가 없어 감사 로그 기록 전에 삭제가 완료되지 않을 수 있습니다.
5. **`approveRequest` 권한 검사 누락** — `"member"` 역할을 포함한 모든 역할이 요청을 승인할 수 있습니다. 역할 체크가 없습니다.
6. **스택 트레이스 노출** — `rejectRequest`가 응답 객체에 `err.stack`을 포함해 내부 정보를 외부에 노출합니다.
7. **`getRequest` 권한 검사 없음** — 인증된 사용자라면 누구든 소유권이나 역할에 관계없이 임의의 요청을 조회할 수 있습니다.
