# Workleisure: Routing & Access Control 

Workleisure uses a centralized routing architecture based on `react-router-dom` (v6+), with granular access control logic to manage its multi-role environment.

## 1. Routing Configuration (`App.jsx`)
The application defines its entire navigation structure using `createBrowserRouter`. Routes are categorized into two types:
* **Public Routes:** Home, About, Sign-in, Register, Forgot Password, and Privacy Policy. These are accessible without authentication.
* **Feature Portals:** Grouped by user role and wrapped in `AppLayout` or `WorkspaceLayout`.

## 2. Guarding Mechanisms
The frontend enforces access control through two specialized wrapper components found in `@/components/common/`:

### 2.1 authentication & Role-Based Access (`ProtectedRoute`)
All private feature routes are wrapped in a `<ProtectedRoute />`.
* **Verification:** Checks the `isAuthenticated` flag from the `auth` Redux slice.
* **Role Check:** Accepts an `allowedRoles` array (e.g., `['admin']`, `['entity_manager']`). If the user's role doesn't match, they are redirected to `/unauthorized`.
* **Redirection:** If the user is unauthenticated, it redirects them to `/signin` while preserving their intended location in the `state` for post-login redirection.

### 2.2 Profile Completion Guard (`ProfileCompletionGuard`)
Specifically for **Working Professionals** and **Entity Managers**, the app ensures onboarding is complete before allowing access to the dashboard.
* **Logic:** Checks the `is_profile_complete` field on the user object.
* **Enforcement:** If `false`, it redirects the user to their respective `/profile` edit page and blocks access to core features like bookings or wallet management.

## 3. Dynamic Layouts
The app switches between layouts based on the context:
* `WorkspaceLayout`: Used for the search-heavy Workspace listing and detail pages.
* `AppLayout`: Used for the management portals (Admin, EM, Org).
* `EntityOnboardingStepper`: Wraps Entity Manager routes during the initial setup to guide them through legal and configuration steps.

## 4. Performance: Lazy Loading
To optimize bundle size, almost every page is imported using `React.lazy()` and wrapped in a `<Suspense />` with a `Loading` fallback. This ensures that an Admin doesn't have to download the code for the Employer portal, and vice versa.
