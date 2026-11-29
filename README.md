# Newsora Web

React frontend for the Newsora public news site and newsroom CMS. Public pages load content from the backend API; newsroom screens require authentication.

Backend repository: https://github.com/HoHaiHa/news-app-back-end

## Features

### Public site

- Homepage, category pages, article details, latest news, and search.
- Country-aware content for Vietnam and the United States.
- Category and topic discovery.
- Photo, video, and podcast listings and detail pages.
- Related stories, sharing, print, and locally saved stories.
- MyVNE reading preferences stored in the browser.
- Responsive shared header and footer.
- Page titles, descriptions, canonical links, social metadata, and article structured data.

### Newsroom CMS

- JWT-protected sign-in and an editorial dashboard.
- Create and edit articles with rich text, image upload, country targeting, categories, topics, and SEO fields.
- Filter articles by status and update a status from the article list.
- Manage categories, topics, media, site settings, users, and audit history.
- ADMIN and EDITOR capabilities; authorization is enforced by the backend.

## Technology

- React 19
- Create React App / react-scripts 5
- React Router
- CSS

## Requirements

Node.js and npm; Node.js 20 LTS is recommended. The backend must be running locally or at a reachable API URL.

## Run locally

~~~powershell
npm install
Set-Content .env.local 'REACT_APP_API_URL=http://localhost:8080/api'
npm start
~~~

Open http://localhost:3000. The CMS sign-in page is at http://localhost:3000/admin/login.

The API base URL defaults to http://localhost:8080/api. Set REACT_APP_API_URL in .env.local when the backend uses a different URL. Create React App reads REACT_APP_* variables at build time; they are included in the browser bundle and must not contain secrets.

## Main routes

### Public

| Page | Route |
| --- | --- |
| Home | / |
| Category | /{categorySlug} |
| Article | /{categorySlug}/{articleSlug} |
| Latest news | /tin-moi-nhat |
| Search | /tim-kiem?q=... |
| Categories and topics | /chuyen-muc |
| Topic | /topic/{slug} |
| Photos | /anh and /anh/{slug} |
| Videos | /video and /video/{slug} |
| Podcasts | /podcast and /podcast/{slug} |
| MyVNE preferences | /myvne |
| About Us | /ve-chung-toi and /us/about-us |
| Privacy Policy | /chinh-sach-bao-mat and /us/privacy-policy |
| Terms of Service | /dieu-khoan-su-dung and /us/terms-of-service |
| Contact Us | /lien-he and /us/contact-us |

### CMS

| Page | Route |
| --- | --- |
| Sign in | /admin/login |
| Dashboard | /admin |
| Articles | /admin/articles |
| New article | /admin/articles/new |
| Edit article | /admin/articles/{id} |
| Categories | /admin/categories |
| Topics | /admin/topics |
| Media library | /admin/media |
| Site settings and SEO | /admin/settings |
| User management | /admin/users |
| Audit history | /admin/audit |

## Public information pages

The About Us, Privacy Policy, Terms of Service, and Contact Us pages share the public site header and footer and are available in Vietnamese and English. The public contact inbox defaults to newsora.dn@gmail.com. Set REACT_APP_PUBLIC_CONTACT_EMAIL in .env.local to override it.

## Backend connection

The frontend calls the backend at the URL configured by REACT_APP_API_URL. For local development, run the backend on port 8080 and allow http://localhost:3000 in its CORS configuration.

Authentication uses short-lived access tokens in memory and a refresh token managed by an HttpOnly cookie from the backend. Administrator passwords and access tokens are not stored in local storage.

Image uploads are sent to the backend and saved under its UPLOAD_DIR. Use persistent storage for uploaded files when deploying.

## Scripts

~~~bash
npm start       # Start the development server
npm run build   # Build optimized static assets into build/
npm test        # Run tests in watch mode
npm run eject   # Eject Create React App configuration (one-way operation)
~~~

## Build and deploy

~~~bash
npm run build
~~~

Deploy the contents of build/ to a static web host. Configure REACT_APP_API_URL before building, serve index.html for client-side routes, and add the deployed site origin to the backend CORS allowlist.

This is a client-rendered single-page app. SEO metadata is generated in the browser; crawlers that do not execute JavaScript may need prerendering or server rendering. The backend provides sitemap and robots endpoints.

## Project structure

~~~text
public/       Static files and HTML template
src/
  api.js      API client, session refresh, and upload helpers
  App.js      Public routes, CMS pages, and shared layout
  App.css     Responsive site and CMS styles
~~~

## Related links

- API docs (local): http://localhost:8080/swagger-ui.html
- OpenAPI JSON (local): http://localhost:8080/v3/api-docs
- Backend source: https://github.com/HoHaiHa/news-app-back-end

## API documentation on GitHub

The backend repository includes a static [OpenAPI 3.1 specification](https://github.com/HoHaiHa/news-app-back-end/blob/main/openapi.json), viewable on GitHub without running the API. This file is the committed API contract; see the backend README for local Swagger UI instructions.
## API reference

- Interactive Swagger UI on GitHub Pages: https://hohaiha.github.io/news-app-back-end/
- Static OpenAPI 3.1 file on GitHub: https://github.com/HoHaiHa/news-app-back-end/blob/main/openapi.json

The hosted viewer reads the committed specification and does not require a running API server.