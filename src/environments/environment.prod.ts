export const environment = {
  production: true,
  // Same-origin reverse proxy should route /api/v1 to the SmartOps backend.
  // Override this value for deployments where the API is hosted separately.
  apiUrl: '/api/v1',
  // Empty means derive ws:// or wss:// from the current page origin.
  wsUrl: ''
};
