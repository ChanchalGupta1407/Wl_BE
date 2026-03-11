# Workleisure: Organisation (B2B) Workflow Documentation (Part 8)

Workleisure supports a B2B model where companies can create `Organisation` profiles, invite their employees, fund a shared wallet, and track employee workspace attendance.

## 1. Organisation Registration & Admin Verification
A user can register with the role `organisation`.
* **Creation (`POST /api/organisations`):** The owner submits company details (GST, company type, contact info).
* **Admin Audit (`PUT /api/admin/organisations/:id/verify`):** Just like physical Entities, Organisations are placed in a `Pending` state. Platform Admins must review their credentials and verify them. Verification triggers an Email and In-App push notification to the owner.

## 2. Team Building (Employee Invitation Workflow)
Once verified, the Organisation Owner can begin assembling their corporate team.

### 2.1 Sending Invitations (`POST /api/organisations/:id/employees/invite`)
1. The Owner inputs an email address and a specific role (e.g., `employee`, `manager`).
2. The backend generates a secure, 32-byte hex `token` and saves an `Invitation` document with `status: 'pending'`.
3. An email is dispatched containing a magic link (e.g., `https://workleisure.in/invitations/{token}`).

### 2.2 Accepting Invitations (`POST /api/employees/invitations/:token/respond`)
1. The invited user clicks the link. If they don't have an account, the frontend prompts them to signup first.
2. Upon hitting the API with a `response: 'accept'`:
   * The system validates the token.
   * Modifies the `User` document: assigns them the `organisation` ObjectID and updates their `role`.
   * Pushes the User's ObjectID into the `Organisation.employees` array.
   * Marks the `Invitation` object as `accepted`.
   * Triggers notifications to both the Employee and the Owner.

*Alternatively, the Owner can manually create and add an employee directly (`POST /api/admin/organisations/employees`), bypassing the email flow.*

## 3. Operations & Attendance Tracking

### 3.1 Clock-In & Clock-Out
Employees use Workleisure for their daily workspace.
* **Clock In (`POST /api/organisations/bookings/:id/clock-in`)**: When the employee arrives at the Entity for their workspace booking, they hit this endpoint. The backend updates the `Booking` document with a `clockInTime` timestamp.
* **Clock Out (`POST /api/organisations/bookings/:id/clock-out`)**: Marks the `clockOutTime` on departure.

### 3.2 Owner Dashboards
The Organisation Owner has access to specific analytics endpoint (`GET /api/organisations/:id/dashboard-stats` and `GET /api/organisations/:id/attendance`).
* **Attendance Ledger:** The owner can fetch a paginated list of all bookings made by their `employees` list, viewing exact clock-in/out times.
* **Financial Oversight:** The owner tracks the `totalRevenue` (amount spent by the company/employees on bookings).
* **Access Control:** The owner can instantly revoke access using `PUT .../block-status` preventing an ex-employee from booking under the company name or using the `sharedWalletBalance`.
