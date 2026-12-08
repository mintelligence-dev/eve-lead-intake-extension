# eve Lead Intake Extension

รับอีเมลจากลูกค้า หาข้อมูลบริษัทผู้ส่ง ให้คะแนนแล้วบันทึกเป็น lead (Hot / Warm / Cold) ลง Postgres หรือ Google Sheet และตอบกลับอัตโนมัติพร้อมลิงก์ฟอร์มให้ลูกค้ายืนยันข้อมูลติดต่อ ทำเป็น extension สำหรับ agent ที่สร้างด้วย [eve](https://eve.dev) และมีแอปตัวอย่างที่ใช้งานได้ครบ

[![CI](https://github.com/mintelligence-dev/eve-lead-intake-extension/actions/workflows/ci.yml/badge.svg)](https://github.com/mintelligence-dev/eve-lead-intake-extension/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![eve](https://img.shields.io/badge/eve-1.9-black)](https://eve.dev)
[![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=next.js)](https://nextjs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![eve on npm](https://img.shields.io/npm/v/@mintelligence/eve-lead-intake?label=eve)](https://www.npmjs.com/package/@mintelligence/eve-lead-intake)
[![core on npm](https://img.shields.io/npm/v/@mintelligence/eve-lead-intake-core?label=core)](https://www.npmjs.com/package/@mintelligence/eve-lead-intake-core)

> เปลี่ยนชื่อแพ็กเกจแล้ว: `@eve-lead-intake-extension/eve` เป็น `@mintelligence/eve-lead-intake` และ `@eve-lead-intake-extension/core` เป็น `@mintelligence/eve-lead-intake-core` ชื่อเดิมถูก deprecate บน npm แล้ว เปลี่ยนชื่อใน `package.json` และ import ก็พอ ส่วนอื่นเหมือนเดิม

[English](README.md) · **ภาษาไทย**

![หน้า Leads: อีเมลลูกค้าแต่ละฉบับกลายเป็น lead ที่มีคะแนน ข้อมูลติดต่อ และสิ่งที่ลูกค้าต้องการ](docs/screenshot.png)

<sub>ข้อมูลในภาพเป็นข้อมูลสมมติ</sub>

deploy แอปตัวอย่างเป็นของคุณเองได้ด้วยปุ่มเดียว ปุ่มจะให้กรอก key ของ Resend อีเมลผู้ส่ง รหัสเข้าระบบ และ key ของ AI Gateway แล้วตั้งฐานข้อมูล Postgres ให้ ([ทีละขั้น](#ติดตั้งแอปตัวอย่าง))

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fmintelligence-dev%2Feve-lead-intake-extension&root-directory=examples%2Flead-intake-agent&project-name=lead-intake-agent&repository-name=lead-intake-agent&env=RESEND_API_KEY%2CRESEND_FROM_ADDRESS%2CADMIN_USERNAME%2CADMIN_PASSWORD%2CAI_GATEWAY_API_KEY&envDescription=RESEND_API_KEY%3A%20Resend%20%3E%20API%20Keys%20%28Full%20access%29.%20RESEND_FROM_ADDRESS%3A%20onboarding%40resend.dev%20until%20your%20domain%20is%20verified.%20ADMIN_USERNAME%20%2F%20ADMIN_PASSWORD%3A%20the%20web%20login%20you%20choose.%20AI_GATEWAY_API_KEY%3A%20Vercel%20%3E%20AI%20Gateway%20%3E%20API%20Keys%2C%20with%20a%20budget.%20Postgres%20%28Neon%29%20is%20set%20up%20on%20this%20page.%20After%20deploying%2C%20add%20the%20Resend%20webhook%20%28see%20README%29.&envLink=https%3A%2F%2Fgithub.com%2Fmintelligence-dev%2Feve-lead-intake-extension%23set-up-resend&stores=%5B%7B%22type%22%3A%22integration%22%2C%22integrationSlug%22%3A%22neon%22%2C%22productSlug%22%3A%22neon%22%2C%22envVarPrefix%22%3A%22DATABASE%22%2C%22allowConnectExistingProduct%22%3Atrue%7D%5D)

ถ้าอยากเก็บ lead ใน Google Sheet แทน ใช้[ปุ่มสำหรับ Google Sheet](#แบบ-google-sheet)

## ใน repo นี้มีอะไร

| | คืออะไร | ใช้ยังไง |
|---|---|---|
| [`packages/eve`](packages/eve) | ตัว eve extension: ช่องทางอีเมล Resend, tool `save_lead`, connection ของ context.dev (`connection/context`), คำสั่ง AI สำหรับรับ lead, งานประจำวัน และ `./desk` ให้หน้าเว็บใช้ | `npm install @mintelligence/eve-lead-intake` แล้ว mount ([เริ่มใช้](#เริ่มใช้-ใส่ใน-agent-ของคุณ)) |
| [`packages/core`](packages/core) | กติกาล้วนๆ ไม่ผูก framework ไม่มี dependency: ฟิลด์ lead, คะแนน, ตรวจเมลอัตโนมัติ, token ที่เซ็นกันปลอม | `npm install @mintelligence/eve-lead-intake-core` |
| [`examples/lead-intake-agent`](examples/lead-intake-agent) | แอปเต็มที่ใช้ extension นี้: ตาราง lead, ตั้งค่าฟิลด์, ฟอร์มลูกค้า, หน้าทดสอบ AI หน้าตาใช้ [Mintel UI](https://mintel-ui.vercel.app) | [ติดตั้งของคุณเอง](#ติดตั้งแอปตัวอย่าง) |

## ทำงานยังไง

```
ลูกค้า ── อีเมล ──▶ Resend ── webhook (มีลายเซ็น) ──▶ /eve/v1/resend
                                                        │
     ข้ามเมลอัตโนมัติและเมลซ้ำ → บันทึกลง Postgres หรือ Google Sheet ("กำลังวิเคราะห์")
                                                        │
   agent: context.dev MCP (หาข้อมูลบริษัท) → save_lead (intent ข้อมูลแยกช่อง คะแนน → รายการเดิม)
                                                        │
ลูกค้า ◀── คำตอบสั้นๆ + ลิงก์ฟอร์ม ── Resend ◀──────────┘
```

1. **บันทึกอีเมลทุกฉบับก่อนเรียก AI** AI ล่มแล้ว lead ก็ไม่หาย
2. **AI อ่านเหมือนพนักงานขาย** หาข้อมูลบริษัทผู้ส่งผ่าน [connection ของ context.dev](https://eve.dev/integrations/context) ใน eve (ไม่บังคับ) กรอกข้อมูลแยกช่อง (ชื่อ ตำแหน่ง บริษัท เบอร์ สินค้า ขนาดทีม งบ ช่วงเวลา สิ่งที่ขอ ความเร่งด่วน) และให้คะแนนพร้อมเหตุผลหนึ่งบรรทัด
3. **สแปมเก็บแยกไว้และไม่ตอบ** ส่วนเมลตอบกลับอัตโนมัติ bounce mailing list และ no-reply ไม่ถึง AI เลย
4. **ลูกค้าได้คำตอบสั้นๆ** ในภาษาของลูกค้า ต่อเธรดเดิม พร้อมลิงก์ยืนยันข้อมูลติดต่อ (มีช่องยินยอม PDPA) AI ไม่ให้ราคาหรือรับปากแทนทีม
5. **ทีมขายดู lead บนหน้าเว็บ** กรองตามคะแนน ค้นหา แก้ไข Export Excel และสั่งวิเคราะห์ใหม่ได้

## หลักความปลอดภัย

| กฎ | บังคับใช้อย่างไร |
|---|---|
| AI ล่มแล้ว lead ไม่หาย | บันทึกอีเมลก่อน (`recordInboundEmail()`) · เรียก model ไม่สำเร็จจะลองซ้ำแล้วสลับ model สำรอง (`resilientModel()`) · รายการค้างถูกส่งให้ AI ใหม่ทุกวันและกดสั่งเองได้ (`redispatchStuckAnalyses()`) |
| ไม่ทำตามคำสั่งในอีเมล | คำสั่ง AI ให้ถือหัวเรื่องและเนื้อหาอีเมลเป็นข้อมูลที่เชื่อไม่ได้ และตอบรับสั้นๆ อย่างเดียว |
| คำตอบมีแค่คำตอบ | ข้อความสุดท้ายถูกส่งเป็นอีเมลตามนั้น คำสั่ง AI จึงห้ามใส่หมายเหตุเรื่อง tool, เลข id หรือวิธีทำงาน |
| AI ไม่เดาข้อมูล | ทุกช่องไม่บังคับ กรอกเฉพาะที่อีเมลบอก · ข้อมูลที่ลูกค้ายืนยันแล้วไม่ถูกเขียนทับ (`completeAnalysis()`) |
| ไม่ตอบสแปมและบอท | ตัดสินสแปมรายเธรด (`threadLeadIsSpam()`) · ตรวจเมลอัตโนมัติจาก header และผู้ส่ง (`isAutomatedEmail()`) · ตอบไม่เกิน 3 ครั้งต่อเธรดต่อวัน |
| webhook ปลอมไม่ได้ | ตรวจลายเซ็นด้วย `RESEND_WEBHOOK_SECRET` และทิ้งเมลที่ส่งซ้ำ |
| ข้อความในอีเมลไม่กลายเป็นสูตรใน Sheet | ถ้าใช้ Google Sheet ระบบเขียนทุกค่าแบบ `RAW` เนื้อเมลที่ขึ้นต้นด้วย `=` จึงยังเป็นข้อความ ไม่ถูกคำนวณเป็นสูตร |
| ลิงก์ฟอร์มลูกค้าปลอมไม่ได้ | แต่ละลิงก์เซ็น HMAC ผูกกับ lead เดียว และหมดอายุใน 14 วัน |

## เริ่มใช้: ใส่ใน agent ของคุณ

มี eve agent อยู่แล้ว ติดตั้ง extension:

```bash
npm install @mintelligence/eve-lead-intake
```

แล้ว mount ด้วยไฟล์เดียว:

```ts
// agent/extensions/lead.ts
import lead from "@mintelligence/eve-lead-intake";

export default lead({
  databaseUrl: process.env.DATABASE_URL,                         // Postgres เจ้าไหนก็ได้
  // …หรือใช้ Google Sheet แทน (เลือกอย่างใดอย่างหนึ่ง):
  // sheets: {
  //   spreadsheetId: process.env.GOOGLE_SHEET_ID!,               // ลิงก์หรือ id ของ Sheet
  //   serviceAccountKey: process.env.GOOGLE_SERVICE_ACCOUNT_KEY!, // JSON key ของ service account
  // },
  // redisUrl: process.env.REDIS_URL,                             // สถานะเธรดอีเมล ต้องมีบน serverless ถ้าใช้ Sheet
  email: { fromAddress: "leads@mail.example.com", replyTo: "inbox@example.com" },
  enrichment: { contextApiKey: process.env.CONTEXT_API_KEY! }, // ไม่ใส่ = ข้ามการหาข้อมูลบริษัท
  form: { baseUrl: "https://leads.example.com" },               // ไม่ใส่ = ไม่แนบลิงก์ฟอร์ม
  dataLanguage: "Thai",
});
```

agent จะได้ `lead__save_lead`, connection `lead__context` (MCP server ของ context.dev เปิดเฉพาะ `brand-retrieve-unified` และ `web-search`), ช่องทาง `lead__resend` (webhook ที่ `/eve/v1/resend`), route "วิเคราะห์ใหม่" และงานประจำวัน คำสั่ง AI ของ extension บอกแค่เรื่องรับ lead ตัวตนและ model ของ agent ยังเป็นของคุณ

หน้าเว็บหรือโค้ดที่ไม่ได้รันใน agent ใช้ `openLeadDesk()` จาก `@mintelligence/eve-lead-intake/desk` ด้วยค่าเดียวกัน เพื่ออ่านและแก้ lead, ฟิลด์, ลิงก์ฟอร์ม และ session ผู้ดูแล แอปตัวอย่างใช้ config ไฟล์เดียวร่วมกันทั้ง mount และ desk: [`lead-intake.config.ts`](examples/lead-intake-agent/lead-intake.config.ts) และ [`lead.desk.ts`](examples/lead-intake-agent/lead.desk.ts) ดูค่าที่ตั้งได้ทั้งหมดใน [`packages/eve`](packages/eve#settings)

ต้องใช้ eve 1.4 ขึ้นไป และ Node.js 24

## ติดตั้งแอปตัวอย่าง

เก็บ lead ได้ทั้งใน **Postgres** หรือ **Google Sheet** เลือกปุ่มใดปุ่มหนึ่ง ส่วนอื่นทำงานเหมือนกัน

### แบบ Postgres

[![Deploy with Vercel: Postgres](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fmintelligence-dev%2Feve-lead-intake-extension&root-directory=examples%2Flead-intake-agent&project-name=lead-intake-agent&repository-name=lead-intake-agent&env=RESEND_API_KEY%2CRESEND_FROM_ADDRESS%2CADMIN_USERNAME%2CADMIN_PASSWORD%2CAI_GATEWAY_API_KEY&envDescription=RESEND_API_KEY%3A%20Resend%20%3E%20API%20Keys%20%28Full%20access%29.%20RESEND_FROM_ADDRESS%3A%20onboarding%40resend.dev%20until%20your%20domain%20is%20verified.%20ADMIN_USERNAME%20%2F%20ADMIN_PASSWORD%3A%20the%20web%20login%20you%20choose.%20AI_GATEWAY_API_KEY%3A%20Vercel%20%3E%20AI%20Gateway%20%3E%20API%20Keys%2C%20with%20a%20budget.%20Postgres%20%28Neon%29%20is%20set%20up%20on%20this%20page.%20After%20deploying%2C%20add%20the%20Resend%20webhook%20%28see%20README%29.&envLink=https%3A%2F%2Fgithub.com%2Fmintelligence-dev%2Feve-lead-intake-extension%23set-up-resend&stores=%5B%7B%22type%22%3A%22integration%22%2C%22integrationSlug%22%3A%22neon%22%2C%22productSlug%22%3A%22neon%22%2C%22envVarPrefix%22%3A%22DATABASE%22%2C%22allowConnectExistingProduct%22%3Atrue%7D%5D)

ปุ่มนี้ติดตั้ง**ระบบแยกของคุณเอง** ใช้ฐานข้อมูล อีเมล และรหัส login ของคุณ

1. กด **Deploy with Vercel** แล้ว login
2. ในส่วน **Storage** เพิ่ม **Neon** เพื่อสร้างฐานข้อมูล Postgres (แพ็กเกจฟรีใช้ได้) เลือก region **Singapore** ให้ตรงกับเซิร์ฟเวอร์ใน `vercel.json` (`sin1`)
3. กรอก 5 ค่าที่ถาม แล้วกด Deploy (สองค่าแรกดูที่[ตั้งค่า Resend](#ตั้งค่า-resend)):
   - `RESEND_API_KEY`
   - `RESEND_FROM_ADDRESS`
   - `ADMIN_USERNAME` และ `ADMIN_PASSWORD`: รหัส login ที่ตั้งเอง
   - `AI_GATEWAY_API_KEY`: Vercel → **AI Gateway** → API Keys → Create key ควรตั้งงบไว้ (AI Gateway → Budgets) เป็นเพดานค่าใช้จ่าย
4. ทำขั้นตอน Resend ด้านล่างให้ครบ ใส่ `RESEND_WEBHOOK_SECRET` และ `RESEND_REPLY_TO` แล้วกด **Redeploy**
5. ส่งอีเมลทดสอบไปที่ที่อยู่รับเมล หรือลอง AI ได้ทันทีที่หน้า**ทดสอบ AI** (`/s`) ซึ่งไม่ส่งอีเมลจริง

### แบบ Google Sheet

[![Deploy with Vercel: Google Sheet](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fmintelligence-dev%2Feve-lead-intake-extension&root-directory=examples%2Flead-intake-agent&project-name=lead-intake-agent&repository-name=lead-intake-agent&env=RESEND_API_KEY%2CRESEND_FROM_ADDRESS%2CADMIN_USERNAME%2CADMIN_PASSWORD%2CGOOGLE_SHEET_ID%2CGOOGLE_SERVICE_ACCOUNT_KEY%2CAI_GATEWAY_API_KEY&envDescription=RESEND_API_KEY%3A%20Resend%20%3E%20API%20Keys%20%28Full%20access%29.%20RESEND_FROM_ADDRESS%3A%20onboarding%40resend.dev%20until%20your%20domain%20is%20verified.%20ADMIN_USERNAME%20%2F%20ADMIN_PASSWORD%3A%20the%20web%20login%20you%20choose.%20AI_GATEWAY_API_KEY%3A%20Vercel%20%3E%20AI%20Gateway%20%3E%20API%20Keys%2C%20with%20a%20budget.%20GOOGLE_SHEET_ID%3A%20the%20spreadsheet%27s%20link%20or%20id.%20GOOGLE_SERVICE_ACCOUNT_KEY%3A%20the%20service%20account%27s%20JSON%20key%3B%20share%20the%20sheet%20with%20its%20client_email%20as%20Editor.%20Redis%20%28Upstash%29%20is%20set%20up%20on%20this%20page.%20After%20deploying%2C%20add%20the%20Resend%20webhook%20%28see%20README%29.&envLink=https%3A%2F%2Fgithub.com%2Fmintelligence-dev%2Feve-lead-intake-extension%23deploy-the-example-app&stores=%5B%7B%22type%22%3A%22integration%22%2C%22integrationSlug%22%3A%22upstash%22%2C%22productSlug%22%3A%22upstash-kv%22%2C%22allowConnectExistingProduct%22%3Atrue%7D%5D)

1. [ตั้งค่า Google Sheets](#ตั้งค่า-google-sheets) ก่อน ต้องมีลิงก์ Sheet และ key ของ service account
2. กด **Deploy with Vercel** แล้ว login
3. ในส่วน **Storage** เพิ่ม **Upstash** เพื่อสร้าง Redis (แพ็กเกจฟรีใช้ได้) ระบบตั้ง `REDIS_URL` ให้เอง ใช้เก็บสถานะเธรดอีเมลให้คำตอบต่อเธรดเดิม (Sheet เก็บแทนไม่ได้) เลือก region **Singapore**
4. กรอก 7 ค่าที่ถาม แล้วกด Deploy:
   - `RESEND_API_KEY` และ `RESEND_FROM_ADDRESS` ([ตั้งค่า Resend](#ตั้งค่า-resend))
   - `GOOGLE_SHEET_ID` และ `GOOGLE_SERVICE_ACCOUNT_KEY`
   - `ADMIN_USERNAME` และ `ADMIN_PASSWORD`: รหัส login ที่ตั้งเอง
   - `AI_GATEWAY_API_KEY`: Vercel → **AI Gateway** → API Keys → Create key ควรตั้งงบไว้ (AI Gateway → Budgets) เป็นเพดานค่าใช้จ่าย
5. ทำขั้นตอน Resend ด้านล่างให้ครบ ใส่ `RESEND_WEBHOOK_SECRET`, `RESEND_REPLY_TO` และ `ADMIN_SESSION_SECRET` แล้วกด **Redeploy**
6. ส่งอีเมลทดสอบไปที่ที่อยู่รับเมล เช่น "สนใจใช้บริการสินค้า" จะเห็นแถวใหม่ในแท็บ **Leads** ภายในไม่กี่วินาที และข้อมูลเติมครบเมื่อ AI วิเคราะห์เสร็จ

โมเดลเรียกผ่าน [AI Gateway](https://vercel.com/ai-gateway) ด้วย `AI_GATEWAY_API_KEY` key เดียวกับ example ของ eve extension ตัวอื่น ถ้าไม่ใส่ key บน Vercel ยังยืนยันตัวตนด้วย OIDC token ได้ แต่ไม่มีงบจำกัดของตัวเอง แก้ environment variable แล้วต้อง **Redeploy** ค่าใหม่ถึงจะมีผล

## ตั้งค่า Google Sheets

ใช้เฉพาะเมื่อเก็บ lead ใน Google Sheet แทน Postgres lead และการตั้งค่าจะอยู่ใน Sheet ไฟล์เดียว แอปเข้าถึงไฟล์ผ่าน **service account** (บัญชี Google สำหรับโปรแกรม):

1. เข้า [Google Cloud console](https://console.cloud.google.com) เลือกหรือสร้าง project แล้วเปิด **Google Sheets API** (APIs & Services → Library)
2. ไปที่ **IAM & Admin → Service Accounts → Create service account** ไม่ต้องให้ role ใดๆ
3. เปิด service account นั้น → **Keys → Add key → Create new key → JSON** จะได้ไฟล์ `.json` เนื้อหาทั้งไฟล์คือ `GOOGLE_SERVICE_ACCOUNT_KEY` (เข้ารหัส base64 ก่อนก็ได้) เป็นความลับ ให้ตั้งเป็น **Sensitive** ใน Vercel
4. สร้าง Google Sheet กด **Share** แล้วเพิ่ม `client_email` ของ service account (ดูในไฟล์ JSON ลงท้าย `….iam.gserviceaccount.com`) เป็น **Editor**
5. คัดลอกลิงก์ของ Sheet มาใส่ `GOOGLE_SHEET_ID` (ใส่เฉพาะ id ระหว่าง `/d/` กับ `/edit` ก็ได้)

ใช้ครั้งแรก แอปสร้าง 2 แท็บพร้อมชื่อคอลัมน์ในแถวที่ 1:

| แท็บ | เก็บอะไร |
|---|---|
| **Leads** | อีเมลละหนึ่งแถว: `id`, `created_at`, `from_email`, `subject`, `body`, `enriched_context` (ข้อมูลบริษัทที่หาได้), `intent`, `score`, `score_reason`, `status`, `fields` (ข้อมูลแยกช่องเป็น JSON), `notes` ตามด้วยคอลัมน์ที่ระบบใช้เอง (`analysis_status`, `thread_id`, `deleted_at`, …) |
| **Settings** | รายการฟิลด์จากหน้า `/settings/fields` และ secret ที่ระบบสุ่มให้เมื่อไม่ได้ตั้ง `ADMIN_SESSION_SECRET` |

เปิดดู กรอง หรือทำกราฟจาก Sheet ได้ตามสะดวก และเพิ่มคอลัมน์ของตัวเองทางขวาได้ ระบบหาคอลัมน์จากชื่อ จึงสลับลำดับคอลัมน์ได้ แต่อย่าลบ ล้าง หรือ sort แถวเอง ให้ลบ lead ที่หน้า `/leads` (แถวยังอยู่ แค่เติม `deleted_at` ลบค่านี้ออกเพื่อกู้คืน) และใช้ filter view แทนการ sort เพราะเลข id ของ lead มาจากตำแหน่งแถว

ตรวจการตั้งค่าจากเครื่องตัวเองได้: กรอก `.env.local` แล้วรัน `npm run build:eve` ที่โฟลเดอร์บนสุดของ repo ตามด้วย `node --env-file=.env.local scripts/check-sheet.mjs` ในโฟลเดอร์ `examples/lead-intake-agent` สคริปต์จะสร้างแท็บและบอกจำนวน lead

## ตั้งค่า context.dev

agent หาข้อมูลบริษัทของผู้ส่งด้วย [context.dev](https://context.dev) ผ่าน MCP server ของเขา ซึ่งเป็น server เดียวกับ [`connection/context`](https://eve.dev/integrations/context) ของ eve ตัวใน registry ให้ผู้ใช้แต่ละคน sign in ผ่าน Vercel Connect แต่อีเมลที่เข้ามาไม่มีผู้ใช้ login อยู่ connection นี้จึง sign in ในนามแอปด้วย API key แทน (context.dev รับ key เป็น Bearer token)

1. สมัคร [context.dev](https://context.dev) แล้วสร้าง key ที่ **Dashboard → API keys** นั่นคือ `CONTEXT_API_KEY` ตั้งเป็น **Sensitive** ใน Vercel
2. แค่นั้น ไม่ต้องตั้ง Vercel Connect

เปิดให้ AI ใช้แค่ 2 tool ที่อ่านข้อมูลอย่างเดียว คือ `brand-retrieve-unified` (ข้อมูลบริษัทจากอีเมลผู้ส่ง) และ `web-search` (ค้นจากโดเมนเมื่อหาไม่เจอ) tool อื่นของ server เช่น สั่ง crawl ที่เสียเงิน หรือแก้การตั้งค่าบัญชี ถูกกรองออก เพราะเนื้ออีเมลเป็นข้อมูลที่เชื่อไม่ได้ ผู้ส่งที่ใช้อีเมลฟรี (gmail.com, outlook.com, …) จะไม่ถูกค้น และการค้นแต่ละครั้งใช้ credit ของ context.dev

## ตั้งค่า Resend

[Resend](https://resend.com) ทำหน้าที่รับอีเมลจากลูกค้าและส่งคำตอบออกไป ต้องเอาค่ามาใส่ 4 ตัว:

| ตัวแปร | คืออะไร | เอามาจากไหน |
|---|---|---|
| `RESEND_API_KEY` | กุญแจให้ระบบส่งคำตอบและอ่านอีเมลขาเข้า | Resend → **API Keys** → Create ต้องเลือก **Full access** (แบบส่งอย่างเดียวอ่านเมลขาเข้าไม่ได้) ขึ้นต้นด้วย `re_` |
| `RESEND_FROM_ADDRESS` | ที่อยู่ผู้ส่งคำตอบ เช่น `leads@mail.example.com` | ที่อยู่บนโดเมนที่ยืนยันแล้วใน Resend → **Domains** ระหว่างที่ยังไม่ยืนยัน ใช้ `onboarding@resend.dev` ได้ แต่ส่งถึงได้เฉพาะบัญชี Resend ของคุณ |
| `RESEND_REPLY_TO` | ที่อยู่รับเมล: ที่ที่ลูกค้าส่งเมลมา และที่ที่เมลกลับมาเวลาลูกค้ากดตอบ | Resend → **Receiving** ถ้าไม่ตั้ง เวลาลูกค้ากดตอบ เมลจะไปที่ที่อยู่ผู้ส่งและอาจไม่มีใครได้รับ |
| `RESEND_WEBHOOK_SECRET` | รหัสยืนยันว่าข้อมูลที่ส่งเข้ามามาจาก Resend จริง ถ้าไม่ตั้ง ระบบจะไม่รับอีเมลเลย | Resend → **Webhooks** → Add webhook ใส่ URL `https://<โดเมนของคุณ>/eve/v1/resend` เลือก event **`email.received`** แล้วคัดลอก signing secret (`whsec_…`) |

ใน Vercel ให้ติ๊ก **Sensitive** ที่ API key และ webhook secret

## แอปตัวอย่าง

| หน้า | ใช้ทำอะไร |
|---|---|
| `/leads` | ตาราง lead หน้าละ 10 รายการ กรองตามคะแนน ค้นหา แก้ไข ลบ (กู้คืนได้) Export Excel และแยกดูสแปมกับ lead ทดสอบ |
| `/settings/fields` | เพิ่ม แก้ชื่อ ซ่อน และเรียงฟิลด์ข้อมูลได้โดยไม่ต้อง deploy มีผลกับอีเมลถัดไป ตาราง ฟอร์ม และ Excel ภายในประมาณ 15 วินาที |
| `/s` | **หน้าทดสอบ AI** จำลองอีเมลแล้วดู AI วิเคราะห์แบบสด ไม่ส่งอีเมลจริง และแยก lead ทดสอบออกจากของจริง |
| `/f/<token>` | **หน้าสาธารณะ** ฟอร์มให้ลูกค้ายืนยันข้อมูลติดต่อ (ลิงก์อยู่ในเมลตอบ) |
| `/login` | เข้าสู่ระบบผู้ดูแล |

- **ภาษา:** ทุกหน้ามีปุ่ม TH / EN และใช้ภาษาของเบราว์เซอร์เป็นค่าเริ่มต้น ข้อมูลที่ AI เขียนเป็นภาษาไทย เปลี่ยนได้ด้วย `LEAD_DATA_LANGUAGE` ส่วนคำตอบใช้ภาษาของลูกค้าเสมอ
- **หน้าตา:** [Mintel UI](https://mintel-ui.vercel.app) (สีแบรนด์ทั้งโหมดสว่างและมืด, ฟอนต์ Manrope + Rubik + IBM Plex Sans Thai) ผ่าน shadcn registry ใน `examples/lead-intake-agent/components.json` เพิ่ม component ได้ด้วย `npx shadcn@latest add @mintel/<ชื่อ>`
- **ฟิลด์:** ค่าทั้งหมดเก็บในคอลัมน์ JSON เดียว (`custom_fields` ใน Postgres หรือ `fields` ใน Sheet) เพิ่มหรือลบฟิลด์ได้โดยไม่ต้องแก้ตาราง ซ่อนฟิลด์แล้วข้อมูลยังอยู่ ค่าเริ่มต้นอยู่ใน [`packages/core/src/lead-schema.ts`](packages/core/src/lead-schema.ts)

### Environment variables

ดูคำอธิบายครบใน [`.env.example`](examples/lead-intake-agent/.env.example) ห้าม commit `.env.local` หรือค่าจริงลง repo

| ตัวแปร | จำเป็น | ใช้ทำอะไร |
|---|---|---|
| `DATABASE_URL` | ✓ (หรือใช้ Sheet) | Postgres เจ้าไหนก็ได้ บน serverless ใช้ URL แบบ pooled ถ้าไม่มี ระบบอ่าน `POSTGRES_URL` แทน |
| `GOOGLE_SHEET_ID`, `GOOGLE_SERVICE_ACCOUNT_KEY` | ✓ (หรือใช้ Postgres) | Google Sheet ที่เก็บ lead แทน Postgres และ JSON key ของ service account ที่ได้รับแชร์ Sheet ([ตั้งค่า Google Sheets](#ตั้งค่า-google-sheets)) ตั้งชุดนี้หรือ `DATABASE_URL` อย่างใดอย่างหนึ่ง |
| `REDIS_URL` | ✓ บน Vercel ถ้าใช้ Sheet | สถานะเธรดอีเมล (หัวเรื่อง Message-ID เช็คเมลซ้ำ) ถ้าไม่มี ระบบเก็บใน Postgres หรือถ้าใช้ Sheet จะเก็บในหน่วยความจำชั่วคราวซึ่งหายทุกครั้งที่ function เริ่มใหม่ คำตอบของลูกค้าอาจกลายเป็น lead ใหม่ ถ้าไม่มีตัวนี้ ระบบอ่าน `KV_URL` แทน |
| `RESEND_API_KEY`, `RESEND_FROM_ADDRESS`, `RESEND_WEBHOOK_SECRET` | ✓ | รับ-ส่งอีเมล ([ตั้งค่า Resend](#ตั้งค่า-resend)) |
| `RESEND_REPLY_TO` | แนะนำ | ที่อยู่รับเมล |
| `ADMIN_USERNAME`, `ADMIN_PASSWORD` | ✓ | login หน้าเว็บ |
| `CONTEXT_API_KEY` | แนะนำ | หาข้อมูลบริษัทผู้ส่งผ่าน MCP server ของ context.dev ([ตั้งค่า context.dev](#ตั้งค่า-contextdev)) ถ้าไม่ใส่ AI ใช้ข้อมูลจากอีเมลอย่างเดียว |
| `AI_GATEWAY_API_KEY` | ✓ | key ของ AI Gateway สำหรับโมเดล ควรตั้งงบไว้ บน Vercel ใช้ OIDC แทนได้ แต่ไม่มีงบจำกัดของตัวเอง |
| `AI_MODEL`, `AI_FALLBACK_MODEL` | | ชื่อ `provider/model` จาก [AI Gateway catalog](https://vercel.com/ai-gateway/models) ค่าเริ่มต้น `anthropic/claude-haiku-5.5` สำรองด้วย `google/gemini-3.5-flash-lite` |
| `GOOGLE_GENERATIVE_AI_API_KEY` | | เรียก Gemini ตรงแทน AI Gateway |
| `COMPANY_NAME`, `PRIVACY_POLICY_URL` | | แสดงในฟอร์มลูกค้า |
| `PUBLIC_APP_URL` | | URL ต้นทางของลิงก์ฟอร์ม ค่าเริ่มต้นคือโดเมน production ของ Vercel |
| `LEAD_DATA_LANGUAGE` | | ภาษาของข้อมูลที่ AI เขียน (ค่าเริ่มต้น `Thai`) |
| `ADMIN_SESSION_SECRET`, `LEAD_FORM_SECRET` | แนะนำถ้าใช้ Sheet | secret สำหรับเซ็น ถ้าไม่ตั้ง ระบบสุ่มให้และเก็บไว้กับ lead (ตาราง `app_settings` หรือแท็บ Settings ซึ่งใครเปิด Sheet ได้ก็เห็น) ถ้าเปลี่ยนค่า ทุกคนถูก logout และลิงก์ฟอร์มที่ส่งไปแล้วใช้ไม่ได้ |
| `SIMULATE_AI_OUTAGE` | | ใช้สาธิตเท่านั้น: `primary` หรือ `all` |

### ค่าใช้จ่าย

- **AI model:** อีเมล 1 ฉบับเรียก model ประมาณ 3 ครั้ง รวมราว 10,000–12,000 input token และ 600 output token (ประเมินจากขนาดคำสั่ง) ใช้ `anthropic/claude-haiku-5.5` ที่เป็นค่าเริ่มต้น ตกประมาณ **$0.0015 ต่ออีเมล** ($0.10 / $0.50 ต่อ 1M token ราคา AI Gateway เมื่อ 10 พ.ย. 2569) ภาษาไทยใช้ token มากกว่าภาษาอังกฤษ model ส่วนใหญ่ใน Gateway ต้องเติม credits ก่อน
- **บริการอื่น:** Vercel แพ็กเกจ Hobby ใช้ทดลองได้ แต่ใช้เชิงพาณิชย์ต้องเป็น Pro และ Hobby รันงานประจำวันได้วันละครั้ง Resend, context.dev, Neon และ Upstash มีแพ็กเกจฟรี ถ้าใช้ Postgres ไม่ต้องมี Redis เพราะสถานะเธรดเก็บในฐานข้อมูลตัวเดียวกัน ส่วน Google Sheets API ใช้ฟรีภายในโควตาต่อนาที (อีเมล 1 ฉบับใช้ราว 12 request)

## พัฒนาต่อ

ต้องใช้ **Node.js 24** รันคำสั่งที่โฟลเดอร์บนสุดของ repo (npm workspaces):

```bash
npm install
cp examples/lead-intake-agent/.env.example examples/lead-intake-agent/.env.local   # กรอกค่าจริง
npm run dev          # http://localhost:3000 โหมด dev ไม่ถาม login
```

| คำสั่ง | |
|---|---|
| `npm run dev` | เปิดแอปตัวอย่าง |
| `npm run typecheck` | ตรวจ type ของ core, extension และแอป |
| `npm test` | เทสต์ของ `packages/core` และที่เก็บ lead ทั้งสองแบบ: Google Sheet ทดสอบกับ Sheets API จำลอง ส่วน Postgres รันเมื่อตั้ง `TEST_DATABASE_URL` เป็นฐานข้อมูลที่ลบข้อมูลได้ |
| `npm run build` | build core, extension และแอป |

ถ้าจะใช้ AI ในเครื่องโดยไม่มี key ให้ลิงก์ Vercel project จากโฟลเดอร์ `examples/lead-intake-agent` ด้วย `npx eve link` ระบบจะเขียน token ของ AI Gateway ลง `.env.local` ให้

```
packages/core/src/              กติกา: ฟิลด์ คะแนน ตรวจเมลอัตโนมัติ รูปแบบข้อความ token ที่เซ็น
packages/eve/extension/         ตัว extension (mount แล้วได้ชื่อ lead__…)
  extension.ts                  ค่าที่ตั้งได้ทั้งหมด (zod)
  instructions/                 ขั้นตอนรับ lead เกณฑ์คะแนน กติกา และรายการฟิลด์ล่าสุด
  tools/                        save_lead
  connections/context.ts        MCP ของ context.dev (connection/context ของ eve) ใช้ API key เปิดเฉพาะ tool ที่อ่านอย่างเดียว
  channels/                     resend (รับ-ส่งอีเมล), lead-admin (วิเคราะห์ใหม่)
  schedules/daily-maintenance   09:00 เวลาไทย: วิเคราะห์รายการค้าง ลบสถานะเธรดที่หมดอายุ (Postgres)
  lib/leads-db.ts               เลือกที่เก็บ lead ตาม config: leads-postgres.ts หรือ leads-sheets.ts
  lib/sheets.ts                 ตัวเชื่อม Google Sheets (service account, เขียนแบบ RAW)
  lib/desk.ts                   openLeadDesk() สำหรับหน้าเว็บ
examples/lead-intake-agent/     แอปตัวอย่าง
  lead-intake.config.ts         config ชุดเดียวใช้ทั้ง mount และหน้าเว็บ (อ่านจาก env)
  agent/                        ตัวตน, model + model สำรอง, mount extension, ช่องทางเว็บ
  app/                          หน้า leads ตั้งค่า ฟอร์มลูกค้า ทดสอบ AI และ login
```

## ข้อจำกัด

- **รองรับ Resend เจ้าเดียว** `packages/eve/extension/channels/resend.ts` ใช้ฟังก์ชันภายในของ `@resend/chat-sdk-adapter` 0.3 อัปเกรดไลบรารีแล้วให้ตรวจไฟล์นี้ก่อน
- **ตั้งต้นจากอีเมล** mount แล้วได้ช่องทางอีเมลเสมอ `save_lead` ใช้จากช่องทางอื่นได้ แต่คำตอบและลิงก์ฟอร์มส่งทางอีเมลเท่านั้น
- **บัญชีผู้ดูแลเดียว** และยังไม่จำกัดจำนวนครั้งที่กรอกรหัสผิด
- **ฐานข้อมูลหรือ Sheet เดียวต่อ process** สำหรับ mount และ desk
- **Google Sheet ไม่ใช่ฐานข้อมูล** (ถ้าเลือกใช้) ไม่มี transaction ระบบเขียนทีละรายการภายใน server instance เดียว แต่สอง instance ยังเขียนซ้อนกันได้ (เกิดยากในปริมาณเมลของทีมขาย) ทุกครั้งที่อ่านจะโหลดทั้งแท็บ Leads เหมาะกับหลักพันแถว ไม่ใช่หลักล้าน และ 1 ช่องเก็บได้ไม่เกิน 50,000 ตัวอักษร อีเมลที่ยาวกว่านั้นถูกตัด
- **เทสต์อัตโนมัติครอบคลุม `packages/core` และที่เก็บ lead ทั้งสองแบบ** ส่วนอีเมลทดสอบด้วยมือ และยังไม่มีแจ้งเตือนเมื่อระบบมีปัญหา

## ร่วมพัฒนา

ยินดีรับ issue และ pull request ก่อนส่ง PR ให้รัน `npm run typecheck`, `npm test` และ `npm run build` ให้ผ่าน ถ้าเป็นการเปลี่ยนแปลงใหญ่ให้เปิด issue คุยกันก่อน ห้าม commit key หรือ `.env.local` ดูกฎทั้งหมดใน [CONTRIBUTING.md](CONTRIBUTING.md) และ [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) · แจ้งช่องโหว่แบบส่วนตัวตาม [SECURITY.md](SECURITY.md)

## ผู้พัฒนา

- [kongkeat](https://github.com/kongkeat): ผู้เขียน Lead Intake Agent เวอร์ชันแรก
- ทีม M Intelligence

## สัญญาอนุญาต

[MIT](LICENSE) © 2026 M Intelligence นำไปใช้ แก้ไข และใช้เชิงพาณิชย์ได้ โดยคงข้อความลิขสิทธิ์และสัญญาอนุญาตไว้
