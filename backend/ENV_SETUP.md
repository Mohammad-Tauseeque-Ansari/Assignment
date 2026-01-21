# Environment Variables Setup

Create a `.env` file in the `backend` directory with the following variables:

```env
# MongoDB Connection URI
# Format: mongodb://[username:password@]host[:port][/database]
# Example for local MongoDB: mongodb://localhost:27017/pdf-extraction
# Example for MongoDB Atlas: mongodb+srv://username:password@cluster.mongodb.net/pdf-extraction
MONGODB_URI=mongodb://localhost:27017/pdf-extraction

# NanoNets API Configuration
# Get your API key from: https://app.nanonets.com/
# Required: Your NanoNets API Key
NANONETS_API_KEY=your_nanonets_api_key_here

# Optional: NanoNets Model ID (if using a custom trained model)
# Leave empty/null to use general OCR endpoint
NANONETS_MODEL_ID=

# Server Port (default: 5000)
PORT=5000
```

## Steps to Setup:

1. Copy this content to a new file named `.env` in the `backend` folder
2. Replace `your_nanonets_api_key_here` with your actual NanoNets API key
3. Update `MONGODB_URI` if your MongoDB is not running locally on default port
4. Save the file

**Note:** The `.env` file is already in `.gitignore` and will not be committed to version control.

