# BUK Clinic System — Diagrams (for the project report)

Mermaid diagrams: view them on GitHub, in VS Code (Mermaid extension), or at mermaid.live.

## 1. Entity-relationship diagram (ERD)

Key relations: `users 1—1 patients` (optional portal account), `patients 1—N visits`,
`appointments 1—1 visits` (optional), `visits 1—1 triage`, `visits 1—1 consultation_records`,
`visits 1—1 prescriptions`, `visits 1—N diagnoses / lab_requests / nursing_notes`,
`patients 1—N immunizations / medical_certificates / referrals / invoices`, `invoices 1—N invoice_items / payments`,
`drugs 1—N stock_movements`, `users 1—N schedules / messages / audit_log`.

```mermaid
erDiagram
    USERS ||--o| PATIENTS : "user_id (portal login)"
    PATIENTS ||--o{ VISITS : "patient_id"
    APPOINTMENTS ||--o| VISITS : "appointment_id"
    VISITS ||--|| TRIAGE : "visit_id"
    VISITS ||--o| CONSULTATION_RECORDS : "visit_id"
    VISITS ||--o| PRESCRIPTIONS : "visit_id"
    VISITS ||--o{ DIAGNOSES : "visit_id"
    VISITS ||--o{ LAB_REQUESTS : "visit_id"
    VISITS ||--o{ NURSING_NOTES : "visit_id"
    PATIENTS ||--o{ IMMUNIZATIONS : "patient_id"
    PATIENTS ||--o{ MEDICAL_CERTIFICATES : "patient_id"
    PATIENTS ||--o{ REFERRALS : "patient_id"
    PATIENTS ||--o{ INVOICES : "patient_id"
    VISITS ||--o{ INVOICES : "visit_id"
    INVOICES ||--o{ INVOICE_ITEMS : "invoice_id"
    INVOICES ||--o{ PAYMENTS : "invoice_id"
    DRUGS ||--o{ STOCK_MOVEMENTS : "drug_id"
    PRESCRIPTIONS ||--o{ STOCK_MOVEMENTS : "prescription_id"
    USERS ||--o{ SCHEDULES : "doctor_id"
    USERS ||--o{ MESSAGES : "sender/receiver"
    USERS ||--o{ AUDIT_LOG : "user_id"
    SERVICES ||..o{ INVOICE_ITEMS : "priced from"

    USERS {
        int id PK
        text role "patient|records|nurse|doctor|lab|pharmacist|admin"
        text name
        text email UK
        text password_hash
        text matric_no
        bool active
        timestamptz last_login_at
        int failed_logins
        timestamptz locked_until
        bool must_change_password
    }
    PATIENTS {
        int id PK
        text patient_no UK "BUKC-YYYY-00001"
        int user_id FK
        text category "student|staff|dependant|other"
        text first_name
        text last_name
        date date_of_birth
        text sex
        text id_no "matric / staff no"
        text blood_group
        text genotype
        text allergies
        text chronic_conditions
        text nok_name
        text photo_url
        bool active
    }
    VISITS {
        int id PK
        int patient_id FK
        int appointment_id FK
        int doctor_id FK
        date visit_date
        int queue_no
        text type "walk_in|appointment|follow_up|emergency"
        text priority "routine|urgent|emergency"
        text status "registered…completed"
        timestamptz created_at
        timestamptz closed_at
    }
    TRIAGE {
        int visit_id PK_FK
        int bp_systolic
        int bp_diastolic
        numeric temperature
        int pulse
        int resp_rate
        int spo2
        numeric weight
        numeric height
        int pain_score
    }
    CONSULTATION_RECORDS {
        int id PK
        int visit_id FK
        text history
        text examination
        text diagnosis
        text treatment_plan
        text advice
        text private_notes
        date follow_up_date
    }
    PRESCRIPTIONS {
        int id PK
        int visit_id FK
        text rx_no
        jsonb items
        timestamptz sent_at
        timestamptz dispensed_at
    }
    LAB_REQUESTS {
        int id PK
        int visit_id FK
        text test_name
        text status "requested|collected|completed|cancelled"
        text result_value
        text flag "normal|high|low|critical"
    }
    NURSING_NOTES {
        int id PK
        int visit_id FK
        text note_type
        text note
    }
    INVOICES {
        int id PK
        text invoice_no
        int visit_id FK
        text status "open|partial|paid|waived|void"
        numeric discount
    }
    PAYMENTS {
        int id PK
        int invoice_id FK
        text receipt_no
        numeric amount
        text method "cash|pos|transfer"
    }
    DRUGS {
        int id PK
        text name UK
        text form
        int reorder_level
        numeric unit_price
    }
    STOCK_MOVEMENTS {
        int id PK
        int drug_id FK
        text kind "receive|dispense|adjust"
        int qty "signed"
        date expiry_date
    }
    SERVICES {
        int id PK
        text name UK
        text category
        numeric price
    }
    CLINIC_SETTINGS {
        text key PK
        text value
    }
    AUDIT_LOG {
        int id PK
        int user_id FK
        text action
        text entity
        text entity_id
        timestamptz created_at
    }
```

## 2. Use-case overview

```mermaid
flowchart LR
    subgraph Actors
        P((Patient))
        R((Records officer))
        N((Nurse))
        D((Doctor))
        L((Lab scientist))
        PH((Pharmacist))
        A((Administrator))
    end
    subgraph System[BUK Clinic System]
        UC1[Register / patient card]
        UC2[Book appointment]
        UC3[Check in / queue ticket]
        UC4[Triage vitals]
        UC5[Consultation + ICD-10 + Rx]
        UC6[Lab result entry]
        UC7[Dispense + stock]
        UC8[Bill + payment + receipt]
        UC9[View own record / bills]
        UC10[Reports + audit]
        UC11[Users / settings / prices]
        UC12[Online video consultation]
    end
    P --> UC2
    P --> UC9
    P --> UC12
    R --> UC1
    R --> UC3
    R --> UC8
    N --> UC4
    D --> UC5
    D --> UC12
    L --> UC6
    PH --> UC7
    A --> UC10
    A --> UC11
```

## 3. Visit workflow (state machine)

```mermaid
stateDiagram-v2
    [*] --> registered: records checks patient in
    registered --> triage: nurse opens triage
    triage --> waiting_doctor: vitals saved, sent to doctor
    registered --> in_consultation: doctor starts (no triage)
    waiting_doctor --> in_consultation: doctor starts
    in_consultation --> awaiting_lab: finish + lab pending
    awaiting_lab --> in_consultation: all results entered
    in_consultation --> awaiting_pharmacy: finish + Rx sent
    in_consultation --> completed: finish, nothing pending
    awaiting_pharmacy --> completed: pharmacist dispenses
    registered --> cancelled: cancel
    triage --> cancelled: cancel
    waiting_doctor --> cancelled: cancel
    completed --> [*]
    cancelled --> [*]
```

## 4. Consultation sequence (one visit, all departments)

```mermaid
sequenceDiagram
    actor R as Records
    actor N as Nurse
    actor D as Doctor
    actor L as Lab
    actor PH as Pharmacy
    participant S as System
    actor Pt as Patient

    R->>S: Check in (queue no + ticket)
    N->>S: Triage vitals (BMI, warnings)
    S-->>D: waiting_doctor
    D->>S: Consultation: notes, ICD-10 dx, Rx, labs
    D->>S: Finish → awaiting_lab
    L->>S: Collect sample, enter result (flag)
    S-->>D: result ready (notification)
    D->>S: Finish again → awaiting_pharmacy
    S-->>Pt: prescription ready message
    PH->>S: Dispense (deduct stock)
    S-->>Pt: visit completed
    R->>S: Invoice auto-charges, take payment
    S-->>Pt: receipt + My bills
    Pt->>S: View health record / print summary
```

## 5. System architecture

```mermaid
flowchart TB
    subgraph Client[Browser]
        L[Landing /login /register]
        DASH[Role dashboards /queue-board]
    end
    subgraph Server[Next.js 16 App Router]
        API[REST API routes /api/*]
        AUTH[JWT cookie auth + role guard]
        MIG[idempotent migrations 001–010]
        LIB[Domain libs: patients, visits, consultation, chart, billing, pharmacy, reports]
    end
    subgraph Data
        DB[(Neon Postgres / embedded PGlite)]
        AUD[(audit_log)]
    end
    JITSI[Jitsi video (JaaS)]

    Client --> API
    API --> AUTH
    AUTH --> LIB
    LIB --> DB
    MIG --> DB
    LIB --> AUD
    DASH -.video.-> JITSI
```

## 6. Data privacy model (who sees what)

```mermaid
flowchart LR
    subgraph Data
        BIO[Biodata / next of kin]
        CLIN[Clinical notes / dx / vitals]
        PRIV[Doctor private notes]
        BILL[Billing]
    end
    PT[Patient] -->|own only| BIO
    PT -->|partial: started visits, completed labs, sent Rx| CLIN
    PT -->|own| BILL
    RC[Records] -->|all| BIO
    RC -->|never| CLIN
    RC -->|all| BILL
    NU[Nurse/Doctor/Admin] -->|all| BIO
    NU -->|all except| PRIV
    LB[Lab / Pharmacy] -->|worklist fields only| BIO
```
