# Contributing to ReleaseGuard AI

Thank you for contributing to **ReleaseGuard AI**!

## Development Workflow
1. Fork or branch from `main` (e.g., `feat/your-feature`).
2. Copy `.env.example` to `.env` for local development. Never commit `.env` or real API keys.
3. Run tests before opening a pull request:
   ```bash
   cd backend && node test.js && node test_integration.js
   cd ../frontend && npm run build
   ```
4. Follow the existing React + Vanilla CSS + Express MVC conventions (no Tailwind CSS or TypeScript).
