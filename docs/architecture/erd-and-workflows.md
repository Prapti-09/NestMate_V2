# NestMate 2.0 — Entity-Relationship & Workflow Diagrams

## 1. Core Entity-Relationship Overview

```mermaid
erDiagram
    USERS ||--o| STUDENT_PROFILES : has
    USERS ||--o| OWNER_PROFILES : has
    USERS ||--o{ SESSIONS : owns
    USERS ||--o{ OWNER_VERIFICATIONS : submits
    USERS ||--o{ PROPERTIES : owns
    PROPERTIES ||--o{ ROOMS : contains
    PROPERTIES ||--o{ PROPERTY_IMAGES : displays
    PROPERTIES ||--o{ PROPERTY_VERIFICATIONS : undergoes
    ROOMS ||--o{ ROOM_BLOCKOUTS : blocks
    ROOMS ||--o{ RENTAL_REQUESTS : receives
    RENTAL_REQUESTS ||--o{ PROPOSED_TERMS : versions
    RENTAL_REQUESTS ||--o| BOOKINGS : confirms_into
    BOOKINGS ||--o{ BOOKING_TERMS : snapshots
    BOOKINGS ||--o| TENANCIES : activates
    TENANCIES ||--o{ RENT_SCHEDULES : defines
    RENT_SCHEDULES ||--o{ RENT_DUES : generates
    RENT_DUES ||--o{ RENT_PAYMENTS : tracks
    RENT_PAYMENTS ||--o{ PAYMENT_EVIDENCE : attaches
    TENANCIES ||--o| SECURITY_DEPOSITS : holds
    SECURITY_DEPOSITS ||--o{ DEPOSIT_TRANSACTIONS : logs
    PROPERTIES ||--o{ UTILITY_BILLS : incurs
    UTILITY_BILLS ||--o{ BILL_ALLOCATIONS : splits
    TENANCIES ||--o{ BILL_ALLOCATIONS : owes
    USERS ||--o{ STUDENT_EXPENSES : tracks_privately
    TENANCIES ||--o| REVIEWS : receives_once
    PROPERTIES ||--o{ CONVERSATIONS : scopes
    CONVERSATIONS ||--o{ MESSAGES : contains
    USERS ||--o{ NOTIFICATIONS : receives
    USERS ||--o{ COMPLAINTS : files
    USERS ||--o{ AUDIT_LOGS : records
```

## 2. Mutual Rental Lifecycle State Machine

```mermaid
stateDiagram-v2
    [*] --> PENDING : Student submits request
    PENDING --> UNDER_REVIEW : Owner begins review
    PENDING --> INFORMATION_REQUESTED : Owner asks info
    UNDER_REVIEW --> INFORMATION_REQUESTED : Owner asks info
    INFORMATION_REQUESTED --> UNDER_REVIEW : Student replies
    PENDING --> AWAITING_STUDENT_CONFIRMATION : Owner accepts terms
    UNDER_REVIEW --> AWAITING_STUDENT_CONFIRMATION : Owner accepts terms
    AWAITING_STUDENT_CONFIRMATION --> CONFIRMED : Student explicitly agrees (row-locked room check)
    AWAITING_STUDENT_CONFIRMATION --> EXPIRED : Acceptance window lapses
    PENDING --> WITHDRAWN : Student withdraws
    UNDER_REVIEW --> WITHDRAWN : Student withdraws
    AWAITING_STUDENT_CONFIRMATION --> WITHDRAWN : Student withdraws
    PENDING --> REJECTED : Owner rejects with reason
    UNDER_REVIEW --> REJECTED : Owner rejects with reason
    CONFIRMED --> CANCELLED : Mutual cancellation agreed
```

## 3. Listing Moderation Gate

```mermaid
flowchart LR
    Draft[Owner Draft] --> Check{Email + Phone + Admin Owner Verified?}
    Check -- No --> Blocked[403 OWNER_NOT_VERIFIED]
    Check -- Yes --> Pending[PENDING_REVIEW]
    Pending --> Admin{Super Admin Review}
    Admin -- Changes Requested --> Changes[CHANGES_REQUESTED]
    Admin -- Rejected --> Rejected[REJECTED with reason]
    Changes --> Pending
    Rejected --> Pending
    Admin -- Approved --> Approved[APPROVED - Public Search]
```
