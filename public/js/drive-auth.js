// /public/js/drive-auth.js

let firebaseInitialized = false;
let cachedAccessToken = null;
let currentGoogleUser = null;
let authStateListeners = [];

// Load external script
function loadScript(src) {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) {
      resolve();
      return;
    }
    const script = document.createElement('script');
    script.src = src;
    script.onload = resolve;
    script.onerror = reject;
    document.head.appendChild(script);
  });
}

// Initialize Google Identity Services
async function initGoogleIdentity() {
  if (firebaseInitialized) return;
  
  await loadScript('https://accounts.google.com/gsi/client');
  
  try {
    const clientId = window.GOOGLE_CLIENT_ID;
    if (!clientId || clientId.trim() === '') {
      throw new Error("GOOGLE_CLIENT_ID is not configured");
    }
    
    window.googleTokenClient = google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: 'https://www.googleapis.com/auth/drive email profile',
      callback: (tokenResponse) => {
        if (tokenResponse && tokenResponse.access_token) {
          cachedAccessToken = tokenResponse.access_token;
          
          // Fetch user profile info
          fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
            headers: { Authorization: `Bearer ${cachedAccessToken}` }
          })
          .then(res => res.json())
          .then(profile => {
            currentGoogleUser = {
              displayName: profile.name,
              email: profile.email,
              photoURL: profile.picture
            };
            authStateListeners.forEach(listener => listener(currentGoogleUser, cachedAccessToken));
          })
          .catch(err => {
            console.error("Failed to fetch user profile", err);
            // Fallback
            currentGoogleUser = { displayName: "Google User", email: "" };
            authStateListeners.forEach(listener => listener(currentGoogleUser, cachedAccessToken));
          });
        }
      },
    });
    
    firebaseInitialized = true;
  } catch (err) {
    console.error("GSI config load error:", err);
  }
}

// Sign in with Google Drive scopes
async function signInWithGoogleDrive() {
  await initGoogleIdentity();
  if (window.googleTokenClient) {
    window.googleTokenClient.requestAccessToken();
  } else {
    throw new Error("Google Token Client not initialized");
  }
}

// Sign out of Google Drive
async function signOutGoogleDrive() {
  if (cachedAccessToken) {
    google.accounts.oauth2.revoke(cachedAccessToken, () => {
      console.log('Access token revoked');
    });
  }
  cachedAccessToken = null;
  currentGoogleUser = null;
  authStateListeners.forEach(listener => listener(null, null));
}

// Add Auth state listener
function onGoogleAuthStateChanged(callback) {
  authStateListeners.push(callback);
  if (firebaseInitialized && currentGoogleUser) {
    callback(currentGoogleUser, cachedAccessToken);
  }
}

// Authenticated fetch wrapper for Google Drive APIs
async function driveApiRequest(endpoint, options = {}) {
  const token = cachedAccessToken;
  if (!token) {
    throw new Error('Authentication required. Access token is missing.');
  }
  
  const headers = {
    ...options.headers,
    'Authorization': `Bearer ${token}`
  };
  
  const res = await fetch(`https://www.googleapis.com/${endpoint}`, {
    ...options,
    headers
  });
  
  if (!res.ok) {
    const errText = await res.text();
    console.error(`Google API Error on ${endpoint}:`, errText);
    throw new Error(`Google API returned status ${res.status}: ${errText}`);
  }
  
  return res.json();
}

// Check if a folder exists and return its ID, otherwise create it
async function getOrCreateFolder(folderName) {
  try {
    // 1. Search for folder
    const searchUrl = `drive/v3/files?q=${encodeURIComponent(
      `name = '${folderName}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
    )}&fields=files(id)`;
    
    const searchResult = await driveApiRequest(searchUrl);
    
    if (searchResult.files && searchResult.files.length > 0) {
      return searchResult.files[0].id;
    }
    
    // 2. Create folder if it doesn't exist
    const createResult = await driveApiRequest('drive/v3/files', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        name: folderName,
        mimeType: 'application/vnd.google-apps.folder'
      })
    });
    
    return createResult.id;
  } catch (error) {
    console.error('Error in getOrCreateFolder:', error);
    throw error;
  }
}

// Export markdown content as file into specific folder
async function createMarkdownFileInFolder(folderId, fileName, content) {
  const metadata = {
    name: fileName,
    parents: [folderId]
  };
  
  const boundary = 'foo';
  const delimiter = `\r\n--${boundary}\r\n`;
  const closeDelimiter = `\r\n--${boundary}--`;
  
  const body = 
    delimiter +
    'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
    JSON.stringify(metadata) +
    delimiter +
    'Content-Type: text/markdown; charset=UTF-8\r\n\r\n' +
    content +
    closeDelimiter;
    
  const response = await driveApiRequest('upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink', {
    method: 'POST',
    headers: {
      'Content-Type': `multipart/related; boundary=${boundary}`
    },
    body: body
  });
  
  return response;
}

// List resume/prep documents from Google Drive
async function listGoogleDrivePrepFiles() {
  const q = `(mimeType = 'application/pdf' or mimeType = 'application/vnd.google-apps.document' or mimeType = 'text/plain' or mimeType = 'text/markdown') and trashed = false`;
  const endpoint = `drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name,mimeType,webViewLink,iconLink,modifiedTime)&pageSize=15`;
  return driveApiRequest(endpoint);
}

// Upload Binary Media (Two-step upload for Blobs)
async function uploadMediaToDrive(folderId, fileName, blob, mimeType) {
  // 1. Upload the raw data
  const uploadRes = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=media', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${cachedAccessToken}`,
      'Content-Type': mimeType
    },
    body: blob
  });
  if (!uploadRes.ok) throw new Error('Failed to upload media data');
  const fileData = await uploadRes.json();
  
  // 2. Update metadata (name and parent folder)
  const metaRes = await driveApiRequest(`drive/v3/files/${fileData.id}?fields=id,webViewLink`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: fileName,
      parents: [folderId]
    })
  });
  return metaRes;
}

// Convert CSV to Google Sheet
async function uploadCsvAsSheet(folderId, fileName, csvContent) {
  const metadata = {
    name: fileName,
    parents: [folderId],
    mimeType: 'application/vnd.google-apps.spreadsheet'
  };
  
  const boundary = 'foo_boundary';
  const delimiter = `\r\n--${boundary}\r\n`;
  const closeDelimiter = `\r\n--${boundary}--`;
  
  const body = 
    delimiter +
    'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
    JSON.stringify(metadata) +
    delimiter +
    'Content-Type: text/csv; charset=UTF-8\r\n\r\n' +
    csvContent +
    closeDelimiter;
    
  return await driveApiRequest('upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink', {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body: body
  });
}

// Convert HTML to Google Doc
async function uploadHtmlAsDoc(folderId, fileName, htmlContent) {
  const metadata = {
    name: fileName,
    parents: [folderId],
    mimeType: 'application/vnd.google-apps.document'
  };
  
  const boundary = 'foo_boundary';
  const delimiter = `\r\n--${boundary}\r\n`;
  const closeDelimiter = `\r\n--${boundary}--`;
  
  const body = 
    delimiter +
    'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
    JSON.stringify(metadata) +
    delimiter +
    'Content-Type: text/html; charset=UTF-8\r\n\r\n' +
    htmlContent +
    closeDelimiter;
    
  return await driveApiRequest('upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink', {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body: body
  });
}

// Automatically expose variables to window
window.DriveAuth = {
  initFirebase: initGoogleIdentity,
  signInWithGoogleDrive,
  signOutGoogleDrive,
  onGoogleAuthStateChanged,
  driveApiRequest,
  getOrCreateFolder,
  createMarkdownFileInFolder,
  uploadMediaToDrive,
  uploadCsvAsSheet,
  uploadHtmlAsDoc,
  listGoogleDrivePrepFiles,
  getAccessToken: () => cachedAccessToken,
  getCurrentUser: () => currentGoogleUser
};
