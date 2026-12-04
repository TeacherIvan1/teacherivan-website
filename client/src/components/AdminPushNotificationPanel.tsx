import React, { useEffect, useState } from 'react';
import { BellRing, Send, Users, CheckCircle2, AlertCircle, Loader2, Clock } from 'lucide-react';
import { getApiUrl } from '../config/api';
import { useAuthStore } from '../modules/auth/authStore';
import { useTranslation } from '../modules/i18n/languageStore';
import type { UserProfile } from '../modules/auth/types';
import type { NotificationActionView } from '../modules/notifications/notificationStore';

interface DispatchedNotification {
  id: string;
  title: string;
  body: string;
  audience: string;
  targetEmail?: string;
  actionView?: string;
  createdAt: string;
}

export const AdminPushNotificationPanel: React.FC = () => {
  const { user } = useAuthStore();
  const { isEs } = useTranslation();

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [audience, setAudience] = useState<'all' | 'free' | 'essential' | 'pro' | 'executive' | 'user'>('all');
  const [targetUserId, setTargetUserId] = useState('');
  const [actionView, setActionView] = useState<NotificationActionView>('path');

  const [students, setStudents] = useState<UserProfile[]>([]);
  const [history, setHistory] = useState<DispatchedNotification[]>([]);
  const [isSending, setIsSending] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const fetchHistoryAndStudents = async () => {
    try {
      const [histRes, usersRes] = await Promise.all([
        fetch(getApiUrl('/api/admin/notifications'), { credentials: 'include' }),
        fetch(getApiUrl('/api/users/export'), { credentials: 'include' }),
      ]);
      if (histRes.ok) {
        const histJson = await histRes.json();
        if (Array.isArray(histJson.notifications)) {
          setHistory(histJson.notifications.slice(0, 8));
        }
      }
      if (usersRes.ok) {
        const usersJson = await usersRes.json();
        if (Array.isArray(usersJson.users)) {
          setStudents(usersJson.users.filter((u: UserProfile) => u.role !== 'admin'));
        }
      }
    } catch {}
  };

  useEffect(() => {
    if (user?.role === 'admin') {
      fetchHistoryAndStudents();
    }
  }, [user?.role]);

  if (user?.role !== 'admin') return null;

  const handleDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMessage(null);
    setErrorMessage(null);

    if (!title.trim() || !body.trim()) {
      setErrorMessage(
        isEs ? 'Completa el título y el mensaje antes de enviar.' : 'Please enter both title and message.'
      );
      return;
    }

    if (audience === 'user' && !targetUserId) {
      setErrorMessage(isEs ? 'Selecciona un estudiante destino.' : 'Please select a target student.');
      return;
    }

    const selectedStudent = students.find((s) => s.id === targetUserId);
    setIsSending(true);
    try {
      const res = await fetch(getApiUrl('/api/admin/notifications/push'), {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim(),
          body: body.trim(),
          audience,
          targetUserId: audience === 'user' ? targetUserId : undefined,
          targetEmail: audience === 'user' ? selectedStudent?.email : undefined,
          actionView,
        }),
      });
      const json = await res.json();
      if (!res.ok || json.error) {
        throw new Error(json.errorEs || json.error || 'Dispatch failed');
      }

      setTitle('');
      setBody('');
      setStatusMessage(
        isEs
          ? `Notificación enviada con éxito (audiencia: ${audience}, ${json.matchedCount ?? 0} usuarios coincidentes).`
          : `Notification dispatched (audience: ${audience}, ${json.matchedCount ?? 0} matched users).`
      );
      fetchHistoryAndStudents();
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setIsSending(false);
    }
  };

  return (
    <section
      id="admin-push-notifications-panel"
      className="p-6 rounded-3xl bg-[#132642] border border-[#E09B30]/40 text-[#FAFAFA] shadow-xl space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#A7C7E7]/20 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-[#E09B30]/20 border border-[#E09B30] flex items-center justify-center text-[#E09B30]">
            <BellRing size={20} />
          </div>
          <div>
            <h3 className="font-montserrat font-extrabold text-base sm:text-lg text-[#FAFAFA]">
              {isEs ? 'Notificaciones Push de Admin (Dev Mode)' : 'Admin Push Notifications (Dev Mode)'}
            </h3>
            <p className="font-inter text-xs text-[#A7C7E7]">
              {isEs
                ? 'Envía avisos en tiempo real por plan o a un estudiante específico en su centro de notificaciones.'
                : 'Dispatch live announcements by plan tier or to an individual student in their notification center.'}
            </p>
          </div>
        </div>
        <span className="px-3 py-1 rounded-full bg-[#E09B30] text-[#091326] text-[10px] font-montserrat font-black uppercase tracking-wider self-start sm:self-center">
          Admin • ivan@teacherivan.com
        </span>
      </div>

      {errorMessage && (
        <div className="p-3 rounded-xl bg-red-500/15 border border-red-400/50 text-red-200 text-xs flex items-center gap-2">
          <AlertCircle size={15} className="shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {statusMessage && (
        <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-400/50 text-emerald-200 text-xs flex items-center gap-2">
          <CheckCircle2 size={15} className="shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form onSubmit={handleDispatch} className="lg:col-span-7 space-y-4">
          <div>
            <label className="block text-xs font-montserrat font-bold uppercase tracking-wider text-[#A7C7E7] mb-1">
              {isEs ? 'Título de la notificación' : 'Notification Title'} *
            </label>
            <input
              id="admin-push-title-input"
              type="text"
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                isEs
                  ? 'ej., Nuevos horarios disponibles para esta semana'
                  : 'e.g., New 1-on-1 slots opened for this week'
              }
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#091326] border border-[#A7C7E7]/30 text-[#FAFAFA] text-xs font-inter focus:outline-none focus:border-[#E09B30]"
            />
          </div>

          <div>
            <label className="block text-xs font-montserrat font-bold uppercase tracking-wider text-[#A7C7E7] mb-1">
              {isEs ? 'Mensaje' : 'Message Body'} *
            </label>
            <textarea
              id="admin-push-body-input"
              rows={3}
              maxLength={500}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder={
                isEs
                  ? 'Escribe el aviso o recordatorio directo para tus estudiantes...'
                  : 'Write a concise announcement or coaching reminder for your students...'
              }
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#091326] border border-[#A7C7E7]/30 text-[#FAFAFA] text-xs font-inter focus:outline-none focus:border-[#E09B30]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-montserrat font-bold uppercase tracking-wider text-[#A7C7E7] mb-1">
                <Users size={12} className="inline mr-1 text-[#E09B30]" />
                {isEs ? 'Audiencia' : 'Target Audience'}
              </label>
              <select
                id="admin-push-audience-select"
                value={audience}
                onChange={(e) => setAudience(e.target.value as any)}
                className="w-full px-3 py-2.5 rounded-xl bg-[#091326] border border-[#A7C7E7]/30 text-[#FAFAFA] text-xs font-inter focus:outline-none focus:border-[#E09B30] cursor-pointer"
              >
                <option value="all">{isEs ? 'Todos los estudiantes' : 'All Students'}</option>
                <option value="pro">Plan Pro (3/sem)</option>
                <option value="executive">Plan Executive (5/sem)</option>
                <option value="essential">Plan Essential (24/7)</option>
                <option value="free">{isEs ? 'Cuentas Gratuitas' : 'Free Accounts'}</option>
                <option value="user">{isEs ? 'Estudiante específico' : 'Specific Student'}</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-montserrat font-bold uppercase tracking-wider text-[#A7C7E7] mb-1">
                {isEs ? 'Acción al hacer clic (opcional)' : 'Target Route (optional)'}
              </label>
              <select
                id="admin-push-action-select"
                value={actionView}
                onChange={(e) => setActionView(e.target.value as NotificationActionView)}
                className="w-full px-3 py-2.5 rounded-xl bg-[#091326] border border-[#A7C7E7]/30 text-[#FAFAFA] text-xs font-inter focus:outline-none focus:border-[#E09B30] cursor-pointer"
              >
                <option value="path">{isEs ? 'Ir a Mi Ruta' : 'Open My Path'}</option>
                <option value="simulator">{isEs ? 'Abrir Simulador IA' : 'Open Voice Lab'}</option>
                <option value="lesson-generator">{isEs ? 'Abrir Generador de Lecciones' : 'Open Lesson Generator'}</option>
                <option value="schedule">{isEs ? 'Ir a Agendar Clases' : 'Open Class Booking'}</option>
                <option value="">{isEs ? 'Solo informativo' : 'Info only (no redirect)'}</option>
              </select>
            </div>
          </div>

          {audience === 'user' && (
            <div>
              <label className="block text-xs font-montserrat font-bold uppercase tracking-wider text-[#A7C7E7] mb-1">
                {isEs ? 'Seleccionar Estudiante' : 'Select Student'} *
              </label>
              <select
                id="admin-push-student-select"
                value={targetUserId}
                onChange={(e) => setTargetUserId(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-[#091326] border border-[#A7C7E7]/30 text-[#FAFAFA] text-xs font-inter focus:outline-none focus:border-[#E09B30] cursor-pointer"
              >
                <option value="">{isEs ? '-- Elige un estudiante --' : '-- Choose a student --'}</option>
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.fullName} ({s.email}) — {(s.plan || 'free').toUpperCase()}
                  </option>
                ))}
              </select>
            </div>
          )}

          <button
            id="admin-push-dispatch-btn"
            type="submit"
            disabled={isSending}
            className="px-6 py-3 rounded-full bg-[#E09B30] hover:bg-[#ECAA41] text-[#091326] font-montserrat font-black text-xs uppercase tracking-wider inline-flex items-center gap-2 cursor-pointer shadow-md disabled:opacity-50"
          >
            {isSending ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
            <span>{isEs ? 'Enviar Notificación Push' : 'Dispatch Push Notification'}</span>
          </button>
        </form>

        {/* Recent Dispatched History */}
        <div className="lg:col-span-5 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="font-montserrat font-bold text-xs uppercase tracking-wider text-[#E09B30] flex items-center gap-1.5">
              <Clock size={13} />
              <span>{isEs ? 'Historial Reciente' : 'Recent Dispatches'}</span>
            </h4>
            <button
              type="button"
              onClick={fetchHistoryAndStudents}
              className="text-[11px] text-[#A7C7E7] hover:underline cursor-pointer"
            >
              {isEs ? 'Actualizar' : 'Refresh'}
            </button>
          </div>

          <div className="space-y-2 max-h-[280px] overflow-y-auto pr-1">
            {history.length === 0 ? (
              <div className="p-4 rounded-2xl bg-[#091326]/60 border border-[#A7C7E7]/15 text-xs text-[#A7C7E7]/70">
                {isEs ? 'Aún no has enviado notificaciones.' : 'No push notifications dispatched yet.'}
              </div>
            ) : (
              history.map((item) => (
                <div
                  key={item.id}
                  className="p-3 rounded-2xl bg-[#091326]/80 border border-[#A7C7E7]/20 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-montserrat font-bold text-xs text-[#FAFAFA] truncate">
                      {item.title}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-[#1A3153] text-[#E09B30] text-[10px] font-mono uppercase shrink-0">
                      {item.audience === 'user' ? item.targetEmail || 'student' : item.audience}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#A7C7E7] line-clamp-2">{item.body}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </section>
  );
};

export default AdminPushNotificationPanel;
