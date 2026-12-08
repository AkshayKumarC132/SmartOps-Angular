SmartOps Unified Frontend

One Angular frontend for Admin, Team Member, and Requester portals.

Login
- Open /login (or the root URL, which redirects to /login).
- Enter your username and password once.
- After authentication, the user's role routes them to the appropriate dashboard:
  - Admin: /dashboard
  - Team Member: /team-member/dashboard
  - Requester: /requester/dashboard
- Legacy login URLs redirect to /login.

Run locally
1. npm install
2. npm start
3. Open http://localhost:4200/login

Set the backend API base URL in the appropriate environment file before running.
Role guards remain enabled for each portal. Backend APIs must continue enforcing role permissions and tenant isolation.
