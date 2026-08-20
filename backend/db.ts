import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import dns from 'dns';

// Force Node.js to use Google's Public DNS to bypass local ISP blocks on SRV lookups
dns.setServers(['8.8.8.8', '8.8.4.4']);

// Load backend .env for MONGODB_URI
dotenv.config({ path: path.join(process.cwd(), 'backend', '.env') });

const MONGODB_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/crackai';

export const connectDB = async () => {
  try {
    const conn = await mongoose.connect(MONGODB_URI);
    console.log(`MongoDB Connected: ${conn.connection.host}`);
  } catch (error) {
    const errMsg = (error as Error).message;
    console.error(`\n==================================================`);
    console.error(`❌ DATABASE CONNECTION ERROR:`);
    console.error(`Error details: ${errMsg}`);
    
    if (errMsg.includes('querySrv ECONNREFUSED') || errMsg.includes('ENOTFOUND')) {
      console.error(`\n💡 TROUBLESHOOTING:`);
      console.error(`This error indicates a DNS resolution issue with MongoDB Atlas.`);
      console.error(`Please try one of the following steps to resolve this:`);
      console.error(`1. Change your network's DNS to Google DNS (8.8.8.8 and 8.8.4.4) or Cloudflare DNS (1.1.1.1).`);
      console.error(`2. If you are behind a corporate network or VPN, try disabling/enabling it.`);
      console.error(`3. If you have MongoDB installed locally, you can change MONGO_URI in 'backend/.env' to:`);
      console.error(`   MONGO_URI=mongodb://127.0.0.1:27017/crackai`);
    }
    console.error(`==================================================\n`);
    
    process.exit(1);
  }
};
