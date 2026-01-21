/**
 * Setup Diagnostic Script
 * Run this to check if your backend environment is properly configured
 */

const fs = require('fs');
const path = require('path');

console.log('🔍 Checking Backend Setup...\n');

let allGood = true;

// Check 1: .env file exists
console.log('1. Checking .env file...');
const envPath = path.join(__dirname, '.env');
if (fs.existsSync(envPath)) {
  console.log('   ✅ .env file exists');
  
  // Check if it has content
  const envContent = fs.readFileSync(envPath, 'utf8');
  if (envContent.includes('NANONETS_API_KEY')) {
    if (envContent.includes('your_nanonets_api_key_here') || envContent.includes('NANONETS_API_KEY=')) {
      console.log('   ⚠️  NANONETS_API_KEY needs to be set');
      allGood = false;
    } else {
      console.log('   ✅ NANONETS_API_KEY is configured');
    }
  } else {
    console.log('   ⚠️  NANONETS_API_KEY not found in .env');
    allGood = false;
  }
} else {
  console.log('   ❌ .env file not found');
  console.log('   💡 Create .env file from ENV_SETUP.md');
  allGood = false;
}

// Check 2: node_modules exists
console.log('\n2. Checking dependencies...');
const nodeModulesPath = path.join(__dirname, 'node_modules');
if (fs.existsSync(nodeModulesPath)) {
  console.log('   ✅ node_modules exists');
  
  // Check critical packages
  const requiredPackages = ['express', 'mongoose', 'pdf-poppler', 'axios', 'exceljs'];
  const missingPackages = [];
  
  requiredPackages.forEach(pkg => {
    const pkgPath = path.join(nodeModulesPath, pkg);
    if (!fs.existsSync(pkgPath)) {
      missingPackages.push(pkg);
    }
  });
  
  if (missingPackages.length > 0) {
    console.log(`   ❌ Missing packages: ${missingPackages.join(', ')}`);
    console.log('   💡 Run: npm install');
    allGood = false;
  } else {
    console.log('   ✅ All required packages installed');
  }
} else {
  console.log('   ❌ node_modules not found');
  console.log('   💡 Run: npm install');
  allGood = false;
}

// Check 3: Directories exist
console.log('\n3. Checking directories...');
const dirs = ['uploads', 'outputs', 'images'];
dirs.forEach(dir => {
  const dirPath = path.join(__dirname, dir);
  if (!fs.existsSync(dirPath)) {
    console.log(`   ⚠️  ${dir}/ directory doesn't exist (will be created automatically)`);
  } else {
    console.log(`   ✅ ${dir}/ directory exists`);
  }
});

// Check 4: Poppler (if on Windows, check common locations)
console.log('\n4. Checking Poppler installation...');
const { execSync } = require('child_process');
try {
  execSync('pdftoppm -h', { stdio: 'ignore' });
  console.log('   ✅ Poppler is installed and in PATH');
} catch (error) {
  console.log('   ⚠️  Poppler might not be installed or not in PATH');
  console.log('   💡 Install Poppler:');
  console.log('      Windows: https://github.com/oschwartz10612/poppler-windows/releases/');
  console.log('      macOS: brew install poppler');
  console.log('      Linux: sudo apt-get install poppler-utils');
  // Don't mark as failure, as it might work anyway
}

// Check 5: MongoDB connection (optional check)
console.log('\n5. MongoDB connection check...');
console.log('   ℹ️  MongoDB connection will be tested when server starts');
console.log('   💡 Ensure MongoDB is running or MongoDB Atlas connection string is correct');

// Summary
console.log('\n' + '='.repeat(50));
if (allGood) {
  console.log('✅ Setup looks good! You can start the server with: npm start');
} else {
  console.log('⚠️  Some issues found. Please fix them before starting the server.');
  console.log('📖 See TROUBLESHOOTING.md for detailed solutions');
}
console.log('='.repeat(50));

