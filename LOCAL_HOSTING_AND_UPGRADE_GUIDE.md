# 🚀 Mainetti IT Asset & Operations Management System
## Microsoft SQL Server (MS SQL) + Windows Server IIS Hosting Guide

এই সিস্টেমটি এখন **সম্পূর্ণরূপে Microsoft SQL Server (MS SQL + Prisma ORM)** এবং **Windows Server IIS Reverse Proxy**-তে চালানোর জন্য প্রস্তুত।

* আপনার Windows Server-এর `.env` ফাইলে `DATABASE_URL="sqlserver://..."` যুক্ত করার সাথে সাথেই পুরো অ্যাপের **লগইন, 2FA, অ্যাসেট, এমপ্লয়ি, টিকিট, ইমেইল সিকিউরিটি, ISP মনিটর, রিপোর্ট, ব্যাকআপ এবং Google Sheets সিঙ্ক**—সবকিছু সরাসরি আপনার লোকাল **MS SQL Server**-এ কাজ করবে।

---

## ধাপ ০: পুরনো ডেটার ব্যাকআপ নেওয়া (Firebase থেকে MS SQL-এ আনার জন্য)
1. পুরনো/ক্লাউড সিস্টেম থেকে ব্রাউজারে `/api/database/export` ওপেন করে বা **Settings → Advanced → Export JSON** থেকে `mainetti_backup_YYYY-MM-DD.json` ফাইলটি ডাউনলোড করে রাখুন।
2. নিরাপত্তার জন্য GitHub-এ `firebase-backup` ব্রাঞ্চে পুরনো কোড সেভ করে রাখতে পারেন।

---

## ধাপ ১: Microsoft SQL Server প্রস্তুত করা (Windows Server-এ ১ বার)
1. **MS SQL Server (Express বা Standard)** এবং **SQL Server Management Studio (SSMS)** ইনস্টল করুন।
2. **SQL Server Configuration Manager** ওপেন করুন:
   - **SQL Server Network Configuration → Protocols for SQLEXPRESS (বা MSSQLSERVER)**-এ যান।
   - **TCP/IP** → Right Click → **Enable** করুন।
   - **TCP/IP Properties → IP Addresses → IPAll**-এ গিয়ে **TCP Port** = `1433` সেট করুন এবং **SQL Server Service** রিস্টার্ট করুন।
3. **SSMS (SQL Server Management Studio)**-তে লগইন করুন:
   - Server-এ Right Click → **Properties → Security** → **SQL Server and Windows Authentication mode** সিলেক্ট করুন।
   - নতুন ডেটাবেজ তৈরি করুন:
     ```sql
     CREATE DATABASE mainetti_inventory;
     ```
   - *(অপশনাল কিন্তু নিরাপদ)* একটি SQL ইউজার বানান অথবা `sa` অ্যাকাউন্ট Enable করে শক্তিশালী পাসওয়ার্ড সেট করুন।

---

## ধাপ ২: `.env` কনফিগার ও অটোমেটিক টেবিল তৈরি (`prisma db push`)
1. প্রজেক্ট ফোল্ডারে `.env.example` কপি করে `.env` ফাইল তৈরি করুন।
2. `.env` ফাইলে আপনার MS SQL Server অনুযায়ী `DATABASE_URL` বসান:

   **উদাহরণ ১ (SQL Authentication — সবচেয়ে সহজ ও স্থিতিশীল):**
   ```env
   DATABASE_URL="sqlserver://localhost:1433;database=mainetti_inventory;user=sa;password=YourStrongPassword123!;encrypt=true;trustServerCertificate=true"
   APP_URL="http://10.176.4.116"
   ```

   **উদাহরণ ২ (SQLEXPRESS Named Instance হলে):**
   ```env
   DATABASE_URL="sqlserver://localhost;instanceName=SQLEXPRESS;database=mainetti_inventory;user=sa;password=YourStrongPassword123!;encrypt=true;trustServerCertificate=true"
   ```

3. এবার Administrator CMD থেকে প্রজেক্ট ফোল্ডারে গিয়ে নিচের কমান্ডগুলো চালান (অথবা সরাসরি `deploy\iis\start-app.bat` চালান):
   ```cmd
   npm install
   npx prisma generate
   npx prisma db push
   npx prisma db seed
   ```
   - `npx prisma db push` কমান্ডটি আপনার MS SQL Server-এ **২২টি টেবিল** স্বয়ংক্রিয়ভাবে তৈরি করে দেবে।
   - `npx prisma db seed` ডিফল্ট অ্যাডমিন (`admin` / `admin123456`), কোম্পানি, লোকেশন ও ক্যাটাগরি তৈরি করবে।

---

## ধাপ ৩: IIS + PM2-তে রান করা
১. প্রজেক্ট ফোল্ডারে `deploy\iis\start-app.bat` রান করুন (অথবা `npm run build` করে `pm2 start deploy\iis\ecosystem.config.cjs`)।
২. আপনার **IIS Site**-এর Physical Path হিসেবে প্রজেক্টের `deploy\iis` ফোল্ডারটি দেখিয়ে দিন এবং ARR-এ **Enable proxy** অন রাখুন।
৩. এবার আপনার সার্ভারের IP/ডোমেইনে ভিজিট করলেই দেখবেন নিচে সাইডবারে **Local Database: MS SQL** দেখাচ্ছে!

---

## ধাপ ৪: পুরনো Firebase ডেটা ১-ক্লিকে MS SQL-এ ইম্পোর্ট করা
১. অ্যাডমিন (`admin` / `admin123456`) দিয়ে লগইন করুন।
২. **Settings → Advanced** ট্যাবে যান।
৩. **Backup Export & MS SQL Data Migration** বক্সে **Import JSON to MS SQL** বাটনে ক্লিক করে আপনার ডাউনলোড করা `mainetti_backup_YYYY-MM-DD.json` ফাইলটি সিলেক্ট করুন।
৪. কয়েক সেকেন্ডের মধ্যেই আপনার সমস্ত পুরনো অ্যাসেট, এমপ্লয়ি, টিকিট, ইমেইল, ISP লাইন এবং সেটিংস MS SQL Server-এ চলে আসবে!

*(বিকল্প CLI পদ্ধতি: `node scripts/import-backup-mssql.mjs mainetti_backup_2026-11-16.json`)*

---

## ধাপ ৫: ভবিষ্যতে GitHub থেকে ১-ক্লিকে কোড + ডাটাবেজ আপডেট
ভবিষ্যতে নতুন ফিচার নিলে সার্ভারে গিয়ে শুধু এই ১টি স্ক্রিপ্ট চালাবেন:
```cmd
deploy\iis\update-from-git.bat
```
এটি স্বয়ংক্রিয়ভাবে `git pull` → `npm install` → `npx prisma generate` → `npx prisma db push` → `npm run build` → `pm2 restart mainetti-itam` সম্পন্ন করবে—**কোনো পুরনো ডেটা নষ্ট হবে না!**
