# Quick Fix for "Upload Failed" Error

## Immediate Steps to Debug

### Step 1: Check if Backend is Running

Open a **new terminal** and run:
```bash
cd backend
npm start
```

**Look for these messages:**
- ✅ `🚀 Backend server running on http://localhost:5000`
- ✅ `✅ MongoDB connected successfully`

**If you see errors:**
- ❌ MongoDB connection error → MongoDB is not running
- ❌ Module not found → Run `npm install` first

---

### Step 2: Check Browser Console

1. Open your browser
2. Press **F12** to open DevTools
3. Go to **Console** tab
4. Click "Extract Data" again
5. Look for the error message

**Common errors you might see:**

**Error: "Failed to fetch" or "Network Error"**
- **Cause:** Backend is not running
- **Fix:** Start backend with `npm start` in backend folder

**Error: "Cannot connect to backend server"**
- **Cause:** Backend is not running on port 5000
- **Fix:** 
  1. Start backend: `cd backend && npm start`
  2. Check if port 5000 is available

**Error: "CORS policy"**
- **Cause:** CORS issue (shouldn't happen, but check)
- **Fix:** Backend already has CORS enabled, restart backend

**Error: "500 Internal Server Error"**
- **Cause:** Server-side error
- **Fix:** Check backend console for detailed error

---

### Step 3: Verify Backend is Accessible

Open browser and go to:
```
http://localhost:5000/health
```

**Expected response:**
```json
{"status":"ok","timestamp":"..."}
```

**If you get "This site can't be reached":**
- Backend is not running
- Start it with `npm start` in backend folder

---

### Step 4: Check Backend Console Output

When you click "Extract Data", check the backend terminal for:

**Good signs:**
```
📄 Processing PDF: filename.pdf (Session: ...)
🖼️  Converting PDF to images...
```

**Error signs:**
```
❌ Error processing PDF: ...
❌ MongoDB connection error: ...
```

---

## Most Common Issues & Quick Fixes

### Issue 1: Backend Not Running
**Symptom:** "Cannot connect to backend server"

**Fix:**
```bash
cd backend
npm start
```

Keep this terminal open!

---

### Issue 2: MongoDB Not Running
**Symptom:** Backend crashes on startup with MongoDB error

**Fix:**

**Windows:**
```bash
# Option 1: Start MongoDB service
net start MongoDB

# Option 2: Run manually (if installed)
mongod --dbpath C:\data\db
```

**Or use MongoDB Atlas (Cloud):**
1. Go to https://www.mongodb.com/cloud/atlas
2. Create free cluster
3. Get connection string
4. Update `.env` file:
```
MONGODB_URI=mongodb+srv://username:password@cluster.mongodb.net/pdf-extraction
```

---

### Issue 3: Missing Dependencies
**Symptom:** "Cannot find module" errors

**Fix:**
```bash
cd backend
npm install
```

---

### Issue 4: Missing .env File
**Symptom:** "NANONETS_API_KEY not configured"

**Fix:**
1. Create `.env` file in `backend/` folder
2. Add:
```
MONGODB_URI=mongodb://localhost:27017/pdf-extraction
NANONETS_API_KEY=your_api_key_here
NANONETS_MODEL_ID=
PORT=5000
```

---

### Issue 5: Port Already in Use
**Symptom:** "Port 5000 already in use"

**Fix:**

**Windows:**
```powershell
# Find process using port 5000
netstat -ano | findstr :5000

# Kill the process (replace PID with actual number)
taskkill /PID <PID> /F
```

**Or change port in .env:**
```
PORT=5001
```

And update frontend `app.component.ts`:
```typescript
private readonly API_BASE_URL = 'http://localhost:5001';
```

---

## Step-by-Step Debugging

1. **Open Terminal 1** - Start Backend
   ```bash
   cd backend
   npm start
   ```
   Wait for: `🚀 Backend server running`

2. **Open Terminal 2** - Start Frontend (if not already running)
   ```bash
   cd frontendd
   npm start
   ```

3. **Open Browser** - Go to `http://localhost:4200`

4. **Open DevTools** - Press F12, go to Console tab

5. **Try Upload** - Click "Extract Data"

6. **Check Both:**
   - Browser Console (F12) - for frontend errors
   - Backend Terminal - for server errors

---

## Still Not Working?

Share these details:

1. **Backend console output** (when you run `npm start`)
2. **Browser console error** (F12 → Console tab)
3. **Network tab** (F12 → Network tab → look for failed request)

This will help identify the exact issue!

