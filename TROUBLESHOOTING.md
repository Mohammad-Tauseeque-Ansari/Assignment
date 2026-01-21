# Troubleshooting Guide - "Upload Failed" Error

## Common Causes and Solutions

### 1. Backend Server Not Running

**Symptoms:**
- Error: "Cannot connect to backend server"
- Status: 0 or Connection Refused

**Solution:**
```bash
cd backend
npm start
```
- Check if server starts on `http://localhost:5000`
- Look for: `🚀 Backend server running on http://localhost:5000`

---

### 2. Missing Dependencies

**Symptoms:**
- Backend crashes on start
- Module not found errors

**Solution:**
```bash
cd backend
npm install
```

**Required packages:**
- express
- multer
- cors
- mongoose
- pdf-poppler
- axios
- exceljs
- dotenv
- fs-extra
- uuid

---

### 3. Missing Environment Variables

**Symptoms:**
- Error: "NANONETS_API_KEY not configured"
- MongoDB connection errors

**Solution:**
1. Create `.env` file in `backend/` directory:
```env
MONGODB_URI=mongodb://localhost:27017/pdf-extraction
NANONETS_API_KEY=your_api_key_here
NANONETS_MODEL_ID=
PORT=5000
```

2. Get NanoNets API key from: https://app.nanonets.com/

---

### 4. MongoDB Not Running

**Symptoms:**
- Error: "MongoDB connection error"
- Backend crashes on startup

**Solution:**

**Windows:**
```bash
# Start MongoDB service
net start MongoDB
# Or run manually
mongod --dbpath C:\data\db
```

**macOS:**
```bash
brew services start mongodb-community
# Or
mongod --config /usr/local/etc/mongod.conf
```

**Linux:**
```bash
sudo systemctl start mongod
# Or
mongod --dbpath /var/lib/mongodb
```

**MongoDB Atlas (Cloud):**
- Use connection string: `mongodb+srv://username:password@cluster.mongodb.net/pdf-extraction`

---

### 5. Poppler Not Installed (PDF to Image Conversion)

**Symptoms:**
- Error: "PDF to image conversion failed"
- "pdftoppm" command not found

**Solution:**

**Windows:**
1. Download from: https://github.com/oschwartz10612/poppler-windows/releases/
2. Extract and add `bin` folder to PATH
3. Verify: Open CMD and run `pdftoppm -h`

**macOS:**
```bash
brew install poppler
```

**Linux:**
```bash
sudo apt-get install poppler-utils
# Or
sudo yum install poppler-utils
```

---

### 6. CORS Issues

**Symptoms:**
- Browser console shows CORS errors
- Request blocked by browser

**Solution:**
- Backend already has CORS enabled: `app.use(cors());`
- If still having issues, check backend is running on correct port
- Verify frontend URL matches backend URL

---

### 7. File Upload Size Limit

**Symptoms:**
- Error: "File too large"
- Upload fails for large PDFs

**Solution:**
- Current limit: 50MB
- To increase, edit `backend/src/index.js`:
```javascript
limits: {
  fileSize: 100 * 1024 * 1024 // 100MB
}
```

---

### 8. Invalid PDF File

**Symptoms:**
- Error: "No images generated from PDF"
- PDF might be corrupted or password-protected

**Solution:**
- Try with a different PDF file
- Ensure PDF is not password-protected
- Check PDF is not corrupted

---

### 9. NanoNets API Issues

**Symptoms:**
- Error: "NanoNets API error"
- Extraction fails

**Solution:**
1. Verify API key is correct in `.env`
2. Check API key is active at https://app.nanonets.com/
3. Check API rate limits
4. Verify internet connection
5. Check NanoNets service status

---

### 10. Port Already in Use

**Symptoms:**
- Error: "Port 5000 already in use"
- Backend won't start

**Solution:**
```bash
# Windows - Find process using port 5000
netstat -ano | findstr :5000
taskkill /PID <PID> /F

# macOS/Linux - Find and kill process
lsof -ti:5000 | xargs kill -9

# Or change port in .env
PORT=5001
```

---

## Debugging Steps

### Step 1: Check Backend Logs
```bash
cd backend
npm start
```
Look for:
- ✅ MongoDB connected successfully
- ✅ Backend server running on http://localhost:5000
- Any error messages

### Step 2: Check Frontend Console
- Open browser DevTools (F12)
- Go to Console tab
- Look for error messages
- Check Network tab for failed requests

### Step 3: Test Backend Directly
```bash
# Test health endpoint
curl http://localhost:5000/health

# Should return:
# {"status":"ok","timestamp":"..."}
```

### Step 4: Verify File Upload
- Check `backend/uploads/` directory
- Files should appear after upload attempt

---

## Quick Checklist

Before reporting issues, verify:

- [ ] Backend is running (`npm start` in backend folder)
- [ ] Frontend is running (`npm start` in frontendd folder)
- [ ] MongoDB is running (local or Atlas)
- [ ] `.env` file exists in `backend/` with correct values
- [ ] All dependencies installed (`npm install` in both folders)
- [ ] Poppler is installed and in PATH
- [ ] NanoNets API key is valid
- [ ] PDF file is valid and not corrupted
- [ ] Browser console shows no CORS errors
- [ ] Network tab shows request reaching backend

---

## Getting More Details

### Enable Detailed Logging

**Backend:**
- Check console output when uploading
- Look for error stack traces
- Check MongoDB connection status

**Frontend:**
- Open browser DevTools (F12)
- Check Console for detailed error messages
- Check Network tab for request/response details

### Common Error Messages

| Error Message | Likely Cause | Solution |
|--------------|--------------|----------|
| "Cannot connect to backend" | Backend not running | Start backend server |
| "NANONETS_API_KEY not configured" | Missing .env file | Create .env with API key |
| "MongoDB connection error" | MongoDB not running | Start MongoDB service |
| "PDF to image conversion failed" | Poppler not installed | Install Poppler |
| "No file uploaded" | File selection issue | Select PDF file first |
| "File too large" | Exceeds size limit | Use smaller PDF or increase limit |

---

## Still Having Issues?

1. Check backend console for detailed error messages
2. Check browser console (F12) for frontend errors
3. Verify all prerequisites are installed
4. Try with a simple, single-page PDF first
5. Check network connectivity
6. Verify API keys and credentials

