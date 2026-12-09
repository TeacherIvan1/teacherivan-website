#!/usr/bin/env node
/**
 * Local helper script to authorize Google Calendar OAuth2 for real Google Meet creation
 * and persist GOOGLE_CALENDAR_REFRESH_TOKEN into local server/.env (gitignored).
 *
 * Usage:
 *   npm run google:calendar-auth -w server
 */
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { exec } from 'child_process';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { google } from 'googleapis';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const serverDir = path.resolve(__dirname, '..');
const envPath = path.join(serverDir, '.env');

if (fs.existsSync(envPath)) {
  dotenv.config({ path: envPath });
} else {
  dotenv.config();
}

const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim();
const port = Number(process.env.CALENDAR_OAUTH_PORT || 4389);
const redirectUri = (
  process.env.GOOGLE_CALENDAR_OAUTH_REDIRECT_URI ||
  `http://localhost:${port}/oauth2callback`
).trim();

if (!clientId || !clientSecret) {
  console.error('[google:calendar-auth] Missing GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET in server/.env.');
  console.error('Add both OAuth2 Desktop/Web client credentials to server/.env and run again.');
  process.exit(1);
}

const oauth2Client = new google.auth.OAuth2(clientId, clientSecret, redirectUri);
const state = crypto.randomBytes(24).toString('hex');
const scopes = ['https://www.googleapis.com/auth/calendar.events'];

const authUrl = oauth2Client.generateAuthUrl({
  access_type: 'offline',
  prompt: 'consent',
  include_granted_scopes: true,
  scope: scopes,
  state,
});

function upsertEnvVar(fileContent, key, value) {
  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const lineRegex = new RegExp(`^${escapedKey}=.*$`, 'm');
  const newLine = `${key}=${value}`;
  if (lineRegex.test(fileContent)) {
    return fileContent.replace(lineRegex, newLine);
  }
  const normalized = fileContent.endsWith('\n') || fileContent.length === 0 ? fileContent : `${fileContent}\n`;
  return `${normalized}${newLine}\n`;
}

function saveTokensToServerEnv(refreshToken) {
  const existing = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : '';
  let updated = upsertEnvVar(existing, 'GOOGLE_CALENDAR_REFRESH_TOKEN', refreshToken);
  if (!/^GOOGLE_CALENDAR_ID=/m.test(updated)) {
    updated = upsertEnvVar(updated, 'GOOGLE_CALENDAR_ID', 'primary');
  }
  fs.writeFileSync(envPath, updated, 'utf8');
}

function openBrowserBestEffort(urlToOpen) {
  if (process.platform === 'win32') {
    exec(`start "" "${urlToOpen}"`);
  } else if (process.platform === 'darwin') {
    exec(`open "${urlToOpen}"`);
  } else {
    exec(`xdg-open "${urlToOpen}"`);
  }
}

const callbackUrlObj = new URL(redirectUri);
const callbackPath = callbackUrlObj.pathname || '/oauth2callback';

const server = http.createServer(async (req, res) => {
  try {
    const reqUrl = new URL(req.url || '/', `http://localhost:${port}`);
    if (reqUrl.pathname !== callbackPath) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }

    const errParam = reqUrl.searchParams.get('error');
    if (errParam) {
      res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(`<h1>Authorization failed</h1><p>${errParam.replace(/[<>&"]/g, '')}</p>`);
      console.error(`[google:calendar-auth] Authorization error: ${errParam}`);
      server.close(() => process.exit(1));
      return;
    }

    const returnedState = reqUrl.searchParams.get('state');
    const code = reqUrl.searchParams.get('code');
    if (!code || returnedState !== state) {
      res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end('<h1>Invalid OAuth callback state or missing code.</h1>');
      console.error('[google:calendar-auth] Invalid state or missing authorization code.');
      server.close(() => process.exit(1));
      return;
    }

    const { tokens } = await oauth2Client.getToken(code);
    const refreshToken = (tokens.refresh_token || '').trim();
    if (!refreshToken) {
      res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end('<h1>No refresh_token returned</h1><p>Revoke prior app consent in your Google account and run again.</p>');
      console.error('[google:calendar-auth] Google did not return a refresh_token.');
      server.close(() => process.exit(1));
      return;
    }

    saveTokensToServerEnv(refreshToken);

    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(
      '<!DOCTYPE html><html><body style="font-family:Inter,system-ui,sans-serif;padding:32px;color:#1A3153;"><h1>Google Calendar Connected</h1><p>Saved <code>GOOGLE_CALENDAR_REFRESH_TOKEN</code> to local <code>server/.env</code>. You can close this tab.</p></body></html>'
    );

    console.log('\n[google:calendar-auth] Success! Saved GOOGLE_CALENDAR_REFRESH_TOKEN and GOOGLE_CALENDAR_ID=primary to server/.env.');
    console.log('Copy the GOOGLE_CALENDAR_REFRESH_TOKEN value from server/.env into your Render Environment Variables (`GOOGLE_CALENDAR_REFRESH_TOKEN`) and ensure `GOOGLE_CALENDAR_ID=primary` is set.\n');
    server.close(() => process.exit(0));
  } catch (err) {
    console.error('[google:calendar-auth] Failed exchanging code for tokens:', err instanceof Error ? err.message : err);
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Failed exchanging OAuth code for tokens.');
    server.close(() => process.exit(1));
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`\n[google:calendar-auth] Listening on ${redirectUri}`);
  console.log('If Google shows redirect_uri_mismatch, add this exact Redirect URI to your OAuth Client in Google Cloud Console:');
  console.log(`  ${redirectUri}\n`);
  console.log('Open this URL in your browser to authorize Google Calendar & Meet creation:\n');
  console.log(authUrl);
  console.log('');
  openBrowserBestEffort(authUrl);
});
