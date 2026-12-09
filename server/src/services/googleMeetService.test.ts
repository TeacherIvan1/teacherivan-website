import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isValidGoogleMeetUrl,
  isConfirmedMeetStatus,
  provisionGoogleMeetForBooking,
  getGoogleMeetProvisionStatus,
  setRuntimeCalendarRefreshToken,
} from './googleMeetService.js';

test('isValidGoogleMeetUrl accepts real Meet room/lookup links and rejects fake/non-Meet URLs', () => {
  assert.equal(isValidGoogleMeetUrl('https://meet.google.com/abc-defg-hij'), true);
  assert.equal(isValidGoogleMeetUrl('https://meet.google.com/lookup/teacherivanroom'), true);
  assert.equal(isValidGoogleMeetUrl('http://meet.google.com/abc-defg-hij'), false);
  assert.equal(isValidGoogleMeetUrl('https://meet.google.com/invalid'), false);
  assert.equal(isValidGoogleMeetUrl('https://example.com/abc-defg-hij'), false);
  assert.equal(isValidGoogleMeetUrl(''), false);

  assert.equal(isConfirmedMeetStatus('confirmed'), true);
  assert.equal(isConfirmedMeetStatus('calendar_created'), true);
  assert.equal(isConfirmedMeetStatus('pending_host_link'), false);
  assert.equal(isConfirmedMeetStatus('auto_generated'), false);
});

test('provisionGoogleMeetForBooking returns pending_host_link when unconfigured and uses verified GOOGLE_MEET_FALLBACK_URL when set', async (t) => {
  const saved = {
    GOOGLE_MEET_FALLBACK_URL: process.env.GOOGLE_MEET_FALLBACK_URL,
    DEFAULT_MEET_LINK: process.env.DEFAULT_MEET_LINK,
    GOOGLE_MEET_ROOM_URL: process.env.GOOGLE_MEET_ROOM_URL,
    TEACHER_MEET_LINK: process.env.TEACHER_MEET_LINK,
  };
  t.after(() => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  delete process.env.GOOGLE_MEET_FALLBACK_URL;
  delete process.env.DEFAULT_MEET_LINK;
  delete process.env.GOOGLE_MEET_ROOM_URL;
  delete process.env.TEACHER_MEET_LINK;

  const pendingAccess = await provisionGoogleMeetForBooking({
    bookingId: 'bkg_test_pending',
    studentName: 'Carlos Test',
    studentEmail: 'carlos@example.com',
    date: '2026-12-10',
    startTime: '15:00',
    endTime: '16:00',
    learningGoal: 'Daily Fluency',
  });

  assert.equal(pendingAccess.meetStatus, 'pending_host_link');
  assert.equal(pendingAccess.meetProvider, 'pending');
  assert.equal(pendingAccess.meetLink, '');

  process.env.GOOGLE_MEET_FALLBACK_URL = 'https://meet.google.com/qrs-tuvw-xyz';
  const configuredAccess = await provisionGoogleMeetForBooking({
    bookingId: 'bkg_test_fallback',
    studentName: 'Carlos Test',
    studentEmail: 'carlos@example.com',
    date: '2026-12-10',
    startTime: '16:00',
    endTime: '17:00',
    learningGoal: 'Daily Fluency',
  });

  assert.equal(configuredAccess.meetStatus, 'confirmed');
  assert.equal(configuredAccess.meetProvider, 'configured-room');
  assert.equal(configuredAccess.meetLink, 'https://meet.google.com/qrs-tuvw-xyz');
  assert.equal(configuredAccess.meetingCode, 'qrs-tuvw-xyz');
});

test('getGoogleMeetProvisionStatus reports pending, fallback_room, and oauth2 modes accurately', (t) => {
  const keys = [
    'GOOGLE_CALENDAR_ID',
    'GOOGLE_MEET_CALENDAR_ID',
    'GOOGLE_CALENDAR_REFRESH_TOKEN',
    'GOOGLE_OAUTH_REFRESH_TOKEN',
    'GOOGLE_CLIENT_ID',
    'GOOGLE_CLIENT_SECRET',
    'GOOGLE_SERVICE_ACCOUNT_EMAIL',
    'GOOGLE_PRIVATE_KEY',
    'GOOGLE_MEET_FALLBACK_URL',
    'DEFAULT_MEET_LINK',
  ];
  const saved: Record<string, string | undefined> = {};
  for (const key of keys) {
    saved[key] = process.env[key];
    delete process.env[key];
  }
  setRuntimeCalendarRefreshToken('');

  t.after(() => {
    setRuntimeCalendarRefreshToken('');
    for (const key of keys) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  });

  const pendingStatus = getGoogleMeetProvisionStatus();
  assert.equal(pendingStatus.configured, false);
  assert.equal(pendingStatus.mode, 'pending');
  assert.equal(pendingStatus.calendarId, 'primary');
  assert.equal(pendingStatus.oauthReady, false);

  process.env.GOOGLE_MEET_FALLBACK_URL = 'https://meet.google.com/abc-defg-hij';
  const fallbackStatus = getGoogleMeetProvisionStatus();
  assert.equal(fallbackStatus.configured, true);
  assert.equal(fallbackStatus.mode, 'fallback_room');
  assert.equal(fallbackStatus.oauthReady, false);

  delete process.env.GOOGLE_MEET_FALLBACK_URL;
  process.env.GOOGLE_CLIENT_ID = 'test-client-id.apps.googleusercontent.com';
  process.env.GOOGLE_CLIENT_SECRET = 'test-client-secret';
  setRuntimeCalendarRefreshToken('1//test-runtime-refresh-token');

  const oauthStatus = getGoogleMeetProvisionStatus();
  assert.equal(oauthStatus.configured, true);
  assert.equal(oauthStatus.mode, 'oauth2');
  assert.equal(oauthStatus.oauthReady, true);
  assert.equal(oauthStatus.calendarId, 'primary');
});
