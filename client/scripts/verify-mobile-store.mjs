import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = process.env.MOBILE_TEST_URL || 'http://localhost:5181';
const profile = {
  id: 'local-review', username: 'reviewer', fullName: 'Store Reviewer', email: 'review@example.test',
  role: 'student', plan: 'free', profileCompleted: true, maxWeeklyClasses: 0, maxDailySessions: 5,
  dateOfBirth: '1990-01-01', country: 'Bolivia',
  learningGoals: { targetLevel: 'B1', primaryGoal: 'Travel', focusSkill: 'Speaking', personalObjective: 'Practice English' },
};
const browser = await chromium.launch();
try {
  for (const [width, lang] of [[360, 'es'], [375, 'en'], [390, 'es']]) {
    const page = await browser.newPage({ viewport: { width, height: 812 }, isMobile: true, hasTouch: true });
    const isEs = lang === 'es';
    let signedIn = false;
    let tokenCalls = 0;
    const requests = [];
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route('**/api/**', async (route) => {
      const url = new URL(route.request().url());
      let status = 200;
      let json = { status: 'ok' };
      if (url.pathname === '/api/auth/login') {
        signedIn = true;
        json = { status: 'ok', user: profile };
      } else if (url.pathname === '/api/auth/me') {
        status = signedIn ? 200 : 401;
        json = signedIn ? { user: profile } : {};
      } else if (url.pathname === '/api/voice/session') {
        await route.fulfill({ status: 204 });
        return;
      } else if (url.pathname === '/api/token') {
        tokenCalls++;
        assert.equal(route.request().headers()['x-ai-consent'], 'teacher-ivan-ai-v2');
        status = 503;
        json = { error: 'Simulated outage' };
      } else if (url.pathname.startsWith('/api/privacy/')) {
        requests.push(route.request().postDataJSON());
        status = 202;
        json = { status: 'received' };
      } else if (url.pathname.startsWith('/api/bookings')) {
        json = { bookings: [], cancelledBookingIds: [] };
      } else if (url.pathname.includes('notification')) {
        json = { notifications: [] };
      }
      await route.fulfill({ status, json });
    });
    async function assertViewport() {
      const sizes = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
      assert.ok(sizes[0] <= sizes[1], `${width}px ${lang} overflow: ${sizes.join(' > ')}`);
    }
    await page.goto(`${base}/?lang=${lang}`, { waitUntil: 'domcontentloaded' });
    const signIn = page.getByRole('button', { name: isEs ? 'Iniciar sesión' : 'Sign in', exact: true });
    await signIn.waitFor();
    await assertViewport();
    assert.ok((await signIn.boundingBox()).height >= 44);
    await signIn.click();
    assert.equal(await page.locator('#google-signin-btn-container-login').count(), 0);
    await assertViewport();
    await page.locator('#auth-signin-username-input').fill('reviewer');
    await page.locator('#auth-signin-password-input').fill('local-test-only');
    await page.locator('#auth-signin-submit-btn').click();
    const voiceTab = page.locator('#mobile-tab-simulator');
    await voiceTab.waitFor();
    await assertViewport();
    await voiceTab.click();

    const mic = page.locator('#mobile-dock-mic-fab');
    await mic.click();
    const ai = page.getByRole('dialog', { name: isEs ? 'Tu voz y tus ejercicios con IA' : 'Your voice and exercises with AI' });
    await ai.getByRole('button', { name: isEs ? 'Ahora no' : 'Not now' }).click();
    assert.equal(tokenCalls, 0);
    await mic.click();
    await ai.getByRole('button', { name: isEs ? 'Aceptar y continuar' : 'Agree and continue' }).click();
    await page.locator('#mobile-voice-cockpit').getByRole('alert')
      .filter({ hasText: isEs ? 'No pudimos conectar con el tutor.' : 'We couldn’t connect to your tutor.' }).waitFor();
    assert.equal(tokenCalls, 1);
    await assertViewport();

    await page.getByRole('button', { name: isEs ? 'Reportar contenido de IA' : 'Report AI content' }).click();
    await page.locator('dialog[open] textarea').fill('Test report');
    await page.locator('dialog[open]').getByRole('button', { name: isEs ? 'Enviar' : 'Send', exact: true }).click();
    await page.locator('dialog[open] [role=status]').waitFor();
    await page.locator('dialog[open]').getByRole('button', { name: isEs ? 'Cerrar' : 'Close', exact: true }).click();

    await page.evaluate(() => { location.hash = '#account-deletion'; });
    await page.locator('dialog[open]').getByRole('button', { name: isEs ? 'Solicitar eliminación' : 'Request deletion' }).click();
    await page.locator('dialog[open] [role=status]').waitFor();
    assert.deepEqual(requests.map(({ type }) => type), ['report_ai_content', 'delete_account']);
    await assertViewport();
    assert.deepEqual(errors, []);
    console.log(`PASS ${width}px ${lang.toUpperCase()} login, navigation, consent, outage, AI reporting, deletion, and layout`);
    await page.close();
  }
} finally {
  await browser.close();
}
