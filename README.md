# Business Analytics — Multi-Company Textile BI Platform

Enterprise Business Intelligence & Data Analytics Web Application built for multi-company textile operations (weaving, dyeing, spinning, and yarn/fabric trading).

## Tech Stack
- **Frontend:** HTML5, CSS3, Vanilla JavaScript (ES Modules), Bootstrap 5, Apache ECharts, Lucide Icons
- **Backend:** Node.js, Express.js REST APIs, ExcelJS (`.xlsx` exports), Googleapis (Sheets API v4)
- **Database:** PostgreSQL (`db/schema.sql`) with automatic persistent local development store fallback

## Quick Start

1. Install dependencies:
   ```bash
   npm install
   ```
2. Optional: Configure PostgreSQL & Google Sheets credentials by copying `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
3. Run the application:
   ```bash
   npm start
   ```
4. Open `http://localhost:3000` in your browser.
