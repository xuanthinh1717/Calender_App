# Calendar & Event Tracker — Project Documentation

This folder contains an extracted audit of the **Website Theo Dõi Lịch và Sự Kiện** (`calendar-event-tracker`) repository, covering its technology stack, UI layout and components, implemented vs. scaffolded features, data models, REST APIs, and test suite.

---

## Documentation Index

| Document | Description |
| :--- | :--- |
| [tech-stack.md](./tech-stack.md) | Tech stack, library versions, TypeScript/Vite/Tailwind configs, workspace scripts, and project constraints. |
| [ui-overview.md](./ui-overview.md) | Page structure, layout hierarchy, visual styling, FullCalendar setup, and per-component UI & interaction audit. |
| [features-and-api.md](./features-and-api.md) | Domain rules, JSON data schema & seed data, feature status matrix, REST API reference, utilities, and test inventory. |

---

## High-Level Summary

- **Project Name:** `calendar-event-tracker` (`v1.0.0`)
- **Architecture:** Monorepo (npm workspaces) split into a **React + Vite + Tailwind CSS + FullCalendar** frontend (`:5173`) and an **Express + JSON File Storage** backend (`:4000`), written strictly in **TypeScript (`strict: true`)**.
- **Access & Persistence Model:**
  - **No Authentication (`FULL_ACCESS_NO_AUTH`):** Local full-access workspace with no login or permissions layer.
  - **JSON File Storage:** Persists data directly to `backend/src/data/db.json` (no external database server).
  - **No WebSockets / Realtime:** Standard HTTP REST requests (`fetch`).
- **Current Development State:**
  - The repository is currently a **working read-only vertical slice + full project skeleton**.
  - **Working end-to-end today:** Viewing calendars in the sidebar, viewing seeded events in the sidebar and on FullCalendar (Month/Week/Day views, Today/Prev/Next navigation), backend health check, JSON storage helpers, and error/retry UI states.
  - **Scaffolded (pending implementation):** All write/filter/delete operations on calendars, events, attendees, and notifications; recurring event expansion; client-side search/category filtering; reminder polling; and the event creation/editing modal (currently triggers a `"Chưa cài đặt chức năng"` placeholder modal in UI and HTTP `501` / `Error('Chưa cài đặt chức năng')` in backend/utils).
