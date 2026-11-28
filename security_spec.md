# Security Specification & Payload-First TDD

## 1. Data Invariants
1. **Strict Ownership Isolation**: Every document in `users`, `schedules`, `tasks`, `transactions`, `budgets`, `subjects`, `assignments`, `goals`, `notifications`, `ai_conversations`, and `ai_reports` belongs to a single authenticated user (`userId == request.auth.uid`) with verified email (`request.auth.token.email_verified == true`).
2. **PII Isolation**: User profile documents in `/users/{userId}` contain email and personal preferences and may only be read (`get`), created, updated, or deleted by `request.auth.uid == userId`. Collection-level `list` on `/users` is denied.
3. **Assignment Integrity**: Every `assignments/{assignmentId}` document must reference an existing `subjects/{subjectId}` document owned by the same user (`get(.../subjects/$(incoming().subjectId)).data.userId == request.auth.uid`), preventing orphaned or cross-tenant references.
4. **Immutable Ownership & Creation Time**: `id`, `userId`, and `createdAt` can never be changed after creation. `createdAt == request.time` on create; `updatedAt == request.time` on create and update.
5. **Strict Key & Size Guards**: Every document enforces `keys().hasAll(...)` and `keys().hasOnly(...)` on create, `affectedKeys().hasOnly(...)` on update, and explicit `.size()` bounds on all strings, numbers, and bounded arrays.
6. **Secure List Queries**: Every `allow list` rule enforces `isSignedIn() && resource.data.userId == request.auth.uid` so unauthenticated or cross-user queries always fail.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Cross-Tenant Create**: Authenticated User A creates `/tasks/task_1` with `userId: "user_b"`.
2. **Unverified Email Write**: Authenticated user with `email_verified: false` attempts to create `/schedules/sch_1`.
3. **Shadow Ghost Field Injection**: Authenticated User A creates `/transactions/tx_1` with extra field `isAdmin: true`.
4. **Path ID Poisoning**: Authenticated User A writes `/tasks/../../../evil` or a 500-char document ID.
5. **Timestamp Forgery on Create**: Authenticated User A creates `/goals/goal_1` with backdated `createdAt`.
6. **Immutable Owner Tampering on Update**: Authenticated User A updates `/tasks/task_1` attempting to reassign `userId` to User B.
7. **Orphaned Assignment Reference**: Authenticated User A creates `/assignments/asg_1` referencing a non-existent or User B's `subjectId`.
8. **Negative/Invalid Monetary Amount**: Authenticated User A creates `/transactions/tx_2` with `amount: -50000`.
9. **Unbounded Array Exhaustion**: Authenticated User A updates `/goals/goal_1` with `aiSteps` array of length > 12.
10. **PII Cross-User Read / Blanket Users List**: Authenticated User A attempts `get(/users/user_b)` or `list(/users)`.
11. **Unscoped Collection List**: Authenticated User A runs `getDocs(collection(db, 'tasks'))` without `where('userId', '==', uid)`.
12. **Client-Spoofed System Report Mutation**: Authenticated User A updates `/ai_reports/rep_1` trying to mutate `createdAt` or inject extra fields.
