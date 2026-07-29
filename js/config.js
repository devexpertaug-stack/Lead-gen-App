/* LeadFlow centralized config.
   The Supabase anon key is a PUBLIC client key — safe to ship in the browser
   ONLY because Row-Level Security is enabled on the `leads` table (see the
   setup SQL in Settings → Cloud sync). Never put the service_role key here. */
window.LF_CONFIG = {
  SUPABASE_URL: 'https://qnzfumcorbyubrurflkb.supabase.co',
  SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFuemZ1bWNvcmJ5dWJydXJmbGtiIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODUyNTE2MTYsImV4cCI6MjEwMDgyNzYxNn0.iGUNaqmEXizGo2RWgdeoKg0WN18zX5PS8PEIJKZKAQk',
  // Base URL of your deployed SMM Scan API (server.py). Fill after you deploy
  // it (e.g. https://leadflow-smm-api.onrender.com). Can also be set in Settings.
  SCAN_API_URL: '',
};
