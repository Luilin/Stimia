
import React, { useState, useEffect } from 'react';
import { Project, ViewState, EffectivePermissions, FULL_PERMISSIONS, MemberPermission } from './types';
import { AccountModal } from './components/AccountModal';
import { SyncStatusBadge } from './components/SyncStatusBadge';
import { TeamManagementModal } from './components/TeamManagementModal';
import { DialogOverlay } from './components/ui/DialogOverlay';
import { downloadBlob } from './services/download';
import { getProjects, saveProject, deleteProject } from './services/storage';
import { deleteProjectAttachments } from './services/attachments';
import { deleteProjectVersions } from './services/projectVersions';
import {
  deleteProjectPriceBooks,
  duplicateProjectPriceBooks,
  externalizePriceBooks,
} from './services/priceBooksStorage';
import { Users, LogIn, Plus, Trash2, FolderOpen, X, Loader2, AlertCircle, HardDrive, Pencil, Download, Upload, Copy, WifiOff, Smartphone, UserRound, Search, ShieldCheck, BookOpen, LayoutTemplate, RotateCcw, Archive, Bell } from 'lucide-react';
import { AuthUser, onAuthStateChanged, signInWithEmail, signInWithGoogle, signOut, isPasswordRecoveryRedirect, onPasswordRecovery, sendPasswordReset, updatePassword } from './services/auth';
import { SUPABASE_MODE } from './services/mode';
import { flushSyncQueue } from './services/supabaseProjects';
import { isGoogleAuthAvailable } from './services/supabase';
import { EXPECTED_SCHEMA_VERSION, checkRemoteSchemaVersion } from './services/schemaVersion';
import { getMfaStatus, verifyTotp } from './services/mfa';
import { isDeleted, isPriceBookLibrary, isRegularProject, isTemplate, restoreProject, softDeleteProject } from './services/projectKinds';
import { createProjectFromTemplate, createTemplateFromProject } from './services/templates';
import { appendAuditEvent } from './services/audit';
import { collectNotifications } from './services/notifications';
import { subscribeProjectList } from './services/realtime';

// L'editor è il pezzo più pesante: lo carichiamo solo quando serve, con
// prefetch in background per mantenere l'uso offline.
const Editor = React.lazy(() => import('./components/Editor').then(module => ({ default: module.Editor })));
const PriceBookLibraryModal = React.lazy(() => import('./components/PriceBookLibraryModal').then(module => ({ default: module.PriceBookLibraryModal })));
const CommandPalette = React.lazy(() => import('./components/CommandPalette').then(module => ({ default: module.CommandPalette })));
const NotificationCenter = React.lazy(() => import('./components/NotificationCenter').then(module => ({ default: module.NotificationCenter })));
const SupplierOfferPage = React.lazy(() => import('./components/SupplierOfferPage').then(module => ({ default: module.SupplierOfferPage })));

const makeProjectId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `p_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;

function findMemberPermission(project: Project, email: string): MemberPermission | undefined {
  if (!email || !project.memberPermissions) return undefined;
  const lower = email.toLowerCase();
  const key = Object.keys(project.memberPermissions).find((k) => k.toLowerCase() === lower);
  return key ? project.memberPermissions[key] : undefined;
}

function permissionsForProject(project: Project, currentUser: { uid: string; email?: string | null }): EffectivePermissions {
  const email = (currentUser.email || '').toLowerCase();
  const isOwner = project.userId === currentUser.uid || (project.createdBy || '').toLowerCase() === email;
  if (isOwner) return FULL_PERMISSIONS;

  const memberPerm = findMemberPermission(project, email);
  if (memberPerm) {
    return {
      canRead: memberPerm.canRead,
      canWrite: memberPerm.canWrite,
      canManageMembers: memberPerm.canManageMembers,
      canEditSAL: memberPerm.canEditSAL,
      canEditPriceBooks: memberPerm.canEditPriceBooks,
      canExport: memberPerm.canExport,
    };
  }

  const collabRole = project.collaborators?.[email] ||
    Object.entries(project.collaborators || {}).find(([k]) => k.toLowerCase() === email)?.[1];

  if (collabRole === 'editor') {
    return { canRead: true, canWrite: true, canManageMembers: false, canEditSAL: true, canEditPriceBooks: true, canExport: true };
  }
  if (collabRole === 'ditta') {
    return { canRead: true, canWrite: false, canManageMembers: false, canEditSAL: false, canEditPriceBooks: false, canExport: true };
  }
  return { canRead: true, canWrite: false, canManageMembers: false, canEditSAL: false, canEditPriceBooks: false, canExport: true };
}

export default function App() {
  const offerToken = React.useMemo(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    return params.get('offerta') || new URLSearchParams(window.location.hash.replace(/^#/, '')).get('offerta');
  }, []);

  const [viewState, setViewState] = useState<ViewState>(ViewState.LOGIN);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProject, setSelectedProject] = useState<Project | null>(null);
  const [loading, setLoading] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isRegistering, setIsRegistering] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Recupero password (link via email) e gestione account.
  const [passwordRecovery, setPasswordRecovery] = useState(
    () => SUPABASE_MODE && isPasswordRecoveryRedirect(),
  );
  const [resetPasswordValue, setResetPasswordValue] = useState('');
  const [resetPasswordConfirm, setResetPasswordConfirm] = useState('');
  const [resetMessage, setResetMessage] = useState<string | null>(null);
  const [resetDone, setResetDone] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [forgotSent, setForgotSent] = useState(false);
  const [forgotBusy, setForgotBusy] = useState(false);
  const [forgotError, setForgotError] = useState<string | null>(null);
  const [showAccountModal, setShowAccountModal] = useState(false);

  // Sfida MFA richiesta dopo il login quando l'utente ha attivato la 2FA.
  const [mfaChallenge, setMfaChallenge] = useState<{ factorId: string } | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [mfaError, setMfaError] = useState<string | null>(null);
  const [mfaBusy, setMfaBusy] = useState(false);

  // Ricerca e ordinamento dei computi in dashboard.
  const [projectQuery, setProjectQuery] = useState('');
  const [projectSort, setProjectSort] = useState<'recent' | 'name'>('recent');
  const [projectView, setProjectView] = useState<'active' | 'templates' | 'trash'>('active');
  const [showLibraryModal, setShowLibraryModal] = useState(false);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [editorTarget, setEditorTarget] = useState<{ projectId: string; nodeId?: string; itemId?: string } | null>(null);

  // In modalità Supabase il login Google compare solo se il provider è attivo.
  const [googleAuthAvailable, setGoogleAuthAvailable] = useState(!SUPABASE_MODE);

  useEffect(() => {
    if (!SUPABASE_MODE) return;
    let cancelled = false;
    isGoogleAuthAvailable().then((available) => {
      if (!cancelled) setGoogleAuthAvailable(available);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => onPasswordRecovery(() => setPasswordRecovery(true)), []);

  // Precarica l'editor quando il browser è inattivo, così resta disponibile offline.
  useEffect(() => {
    let cancelled = false;
    const prefetch = () => {
      if (!cancelled) import('./components/Editor').catch(() => undefined);
    };
    const idle = (window as any).requestIdleCallback as
      | ((callback: () => void, options?: { timeout: number }) => number)
      | undefined;
    const cancelIdle = (window as any).cancelIdleCallback as ((handle: number) => void) | undefined;

    const handle = idle ? idle(prefetch, { timeout: 5000 }) : window.setTimeout(prefetch, 3000);
    return () => {
      cancelled = true;
      if (idle && cancelIdle) cancelIdle(handle);
      else window.clearTimeout(handle);
    };
  }, []);

  // Modal and form inputs
  const [showNewProjectModal, setShowNewProjectModal] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');
  const [newProjectDesc, setNewProjectDesc] = useState('');
  const [newProjectTemplateId, setNewProjectTemplateId] = useState('');

  // Modifica nome/descrizione di un computo esistente
  const [projectToEdit, setProjectToEdit] = useState<Project | null>(null);
  const [editProjectName, setEditProjectName] = useState('');
  const [editProjectDesc, setEditProjectDesc] = useState('');

  // Backup / ripristino
  const [backupMessage, setBackupMessage] = useState<string | null>(null);
  const [schemaWarning, setSchemaWarning] = useState<string | null>(null);
  const backupInputRef = React.useRef<HTMLInputElement>(null);

  // PWA / stato rete
  const [isOnline, setIsOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  const [installPrompt, setInstallPrompt] = useState<{ prompt: () => Promise<void> } | null>(null);

  // Sharing
  const [shareProject, setShareProject] = useState<Project | null>(null);

  // Incrementato quando torna la connessione: forza un riallineamento con il cloud.
  const [syncTick, setSyncTick] = useState(0);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged((user) => {
      void (async () => {
        if (user && SUPABASE_MODE) {
          try {
            const status = await getMfaStatus();
            if (status.required) {
              const factor = status.factors.find(item =>
                ((item as any).factor_type === 'totp' || (item as any).type === 'totp')
                && (item as any).status === 'verified');
              if (factor) {
                setCurrentUser(user);
                setAuthLoading(false);
                setMfaChallenge({ factorId: factor.id });
                setMfaError(null);
                setMfaCode('');
                return;
              }
            }
          } catch {
            // Se il controllo MFA non è disponibile, non bloccare l'accesso.
          }
        }

        setMfaChallenge(null);
        setCurrentUser(user);
        setAuthLoading(false);
        setViewState((previous) => {
          if (user && previous === ViewState.LOGIN) return ViewState.DASHBOARD;
          if (!user) return ViewState.LOGIN;
          return previous;
        });
      })();
    });

    return () => unsubscribe();
  }, []);

  const handleMfaVerify = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!mfaChallenge) return;
    setMfaError(null);
    setMfaBusy(true);
    try {
      await verifyTotp(mfaChallenge.factorId, mfaCode);
      setMfaChallenge(null);
      setMfaCode('');
      setViewState(ViewState.DASHBOARD);
    } catch (error) {
      setMfaError(error instanceof Error ? error.message : 'Codice non valido.');
    } finally {
      setMfaBusy(false);
    }
  };

  const handleMfaCancel = async () => {
    setMfaChallenge(null);
    setMfaCode('');
    await signOut().catch(() => undefined);
    setCurrentUser(null);
    setViewState(ViewState.LOGIN);
  };

  // Carica progetti quando si entra nella Dashboard
  useEffect(() => {
    if (viewState === ViewState.DASHBOARD && currentUser) {
      loadProjects();
    }
  }, [viewState, currentUser, syncTick]);

  // Aggiorna l'elenco quando un altro dispositivo modifica un progetto.
  useEffect(() => {
    if (!SUPABASE_MODE || !currentUser || viewState !== ViewState.DASHBOARD) return;
    return subscribeProjectList(() => { void loadProjects(); });
  }, [currentUser, viewState]);

  // Scorciatoia globale Ctrl+K / Cmd+K per la ricerca.
  useEffect(() => {
    if (!currentUser) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setShowCommandPalette(value => !value);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentUser]);

  // Stato rete e prompt di installazione PWA
  useEffect(() => {
    const goOnline = () => {
      setIsOnline(true);
      if (SUPABASE_MODE) {
        flushSyncQueue()
          .catch(() => undefined)
          .finally(() => setSyncTick((tick) => tick + 1));
      }
    };
    const goOffline = () => setIsOnline(false);
    const beforeInstall = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as unknown as { prompt: () => Promise<void> });
    };

    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    window.addEventListener('beforeinstallprompt', beforeInstall);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('beforeinstallprompt', beforeInstall);
    };
  }, []);

  // Verifica che il database Supabase abbia le migrazioni più recenti.
  useEffect(() => {
    if (!SUPABASE_MODE || !currentUser || !isOnline) return;

    let active = true;
    checkRemoteSchemaVersion().then(check => {
      if (!active) return;
      if (check.status === 'missing') {
        setSchemaWarning('Il database non espone la versione dello schema: applica le migrazioni Supabase più recenti.');
      } else if (check.status === 'ok' && check.version < EXPECTED_SCHEMA_VERSION) {
        setSchemaWarning(`Il database è alla versione ${check.version}, il client richiede la ${EXPECTED_SCHEMA_VERSION}.`);
      } else {
        // 'error' = rete o permessi: non è detto che lo schema sia vecchio.
        setSchemaWarning(null);
      }
    });

    return () => { active = false; };
  }, [currentUser, isOnline]);

  const loadProjects = async () => {
    setLoading(true);
    try {
      const { data, error } = await getProjects();
      if (error) {
        console.error(error);
      }
      const visible = (data || []).filter((p) => {
        if (!currentUser) return true;
        if (p.userId === currentUser.uid) return true;
        if ((p.createdBy || '').toLowerCase() === (currentUser.email || '').toLowerCase()) return true;
        const perm = findMemberPermission(p, currentUser.email || '');
        if (perm) return perm.canRead;
        return true;
      });
      setProjects(visible);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async (e: React.MouseEvent) => {
    e.preventDefault();
    setLoading(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (error: any) {
      console.error("Error during sign in:", error);
      setAuthError('Errore durante il login con Google: ' + (error.message || 'Errore sconosciuto'));
    } finally {
      setLoading(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!email || !password) {
      setAuthError("Inserisci email e password.");
      return;
    }
    setLoading(true);
    try {
      await signInWithEmail(email, password, isRegistering);
    } catch (error: any) {
      console.error("Auth error:", error);
      setAuthError((isRegistering ? 'Errore durante la registrazione: ' : 'Errore durante il login: ') + (error.message || 'Errore sconosciuto'));
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async (event: React.FormEvent) => {
    event.preventDefault();
    setForgotError(null);
    setForgotBusy(true);
    try {
      await sendPasswordReset(email);
      setForgotSent(true);
    } catch (error: any) {
      setForgotError(error?.message || 'Invio del link non riuscito.');
    } finally {
      setForgotBusy(false);
    }
  };

  const handleResetPassword = async (event: React.FormEvent) => {
    event.preventDefault();
    setResetMessage(null);
    if (resetPasswordValue.length < 6) {
      setResetMessage('La password deve avere almeno 6 caratteri.');
      return;
    }
    if (resetPasswordValue !== resetPasswordConfirm) {
      setResetMessage('Le due password non coincidono.');
      return;
    }
    setResetBusy(true);
    try {
      await updatePassword(resetPasswordValue);
      setResetDone(true);
      setResetPasswordValue('');
      setResetPasswordConfirm('');
    } catch (error: any) {
      setResetMessage(error?.message || 'Impossibile aggiornare la password. Il link potrebbe essere scaduto.');
    } finally {
      setResetBusy(false);
    }
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newProjectName.trim() && currentUser) {
      const template = newProjectTemplateId
        ? projects.find(project => project.id === newProjectTemplateId && isTemplate(project))
        : null;

      const newProject: Project = template
        ? createProjectFromTemplate(template, { uid: currentUser.uid, email: currentUser.email || 'unknown' }, newProjectName.trim(), [])
        : {
            id: makeProjectId(),
            name: newProjectName.trim(),
            description: newProjectDesc.trim(),
            lastModified: Date.now(),
            createdBy: currentUser.email || 'unknown',
            userId: currentUser.uid,
            rootWBS: {
              id: 'root',
              code: "",
              name: newProjectName.trim(),
              level: 0,
              children: [],
              items: []
            }
          };

      if (template) {
        newProject.description = newProjectDesc.trim() || template.description || '';
        newProject.priceBooks = await duplicateProjectPriceBooks(template.id, newProject.id, template.priceBooks || []);
      }

      await saveProject(appendAuditEvent(newProject, currentUser.email || 'sistema', 'project.created',
        template ? `Creato dal modello "${template.name}"` : 'Nuovo computo'));
      await loadProjects();
      setShowNewProjectModal(false);
      setNewProjectName('');
      setNewProjectDesc('');
      setNewProjectTemplateId('');
      setProjectView('active');
    }
  };

  const [projectToDelete, setProjectToDelete] = useState<string | null>(null);
  const [projectToPurge, setProjectToPurge] = useState<string | null>(null);

  const handleExportBackup = async () => {
    try {
      setBackupMessage('Preparazione del backup completo…');
      const { exportFullBackup } = await import('./services/fullBackup');
      const blob = await exportFullBackup(projects);
      downloadBlob(blob, `stimia_backup_${new Date().toISOString().slice(0, 10)}.zip`);
      const size = blob.size > 1024 * 1024
        ? `${(blob.size / (1024 * 1024)).toFixed(1)} MB`
        : `${Math.max(1, Math.round(blob.size / 1024))} KB`;
      setBackupMessage(`Backup completo esportato: ${projects.length} ${projects.length === 1 ? 'computo' : 'computi'} (${size}).`);
    } catch (error) {
      console.error('Errore export backup:', error);
      setBackupMessage('Errore durante l’esportazione del backup.');
    }
  };

  const handleImportBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !currentUser) return;

    try {
      if (/\.zip$/i.test(file.name) || file.type === 'application/zip') {
        setBackupMessage('Ripristino del backup completo…');
        const { importFullBackup } = await import('./services/fullBackup');
        const result = await importFullBackup(file);
        await loadProjects();
        setBackupMessage(
          `Ripristinati ${result.projects} computi, ${result.attachments} allegati e ${result.versions} versioni.`,
        );
        return;
      }

      const raw = await file.text();
      const parsed = JSON.parse(raw);
      const incoming: Project[] = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.projects) ? parsed.projects : []);

      const valid = incoming.filter(project => project && project.id && project.name && project.rootWBS);
      if (valid.length === 0) {
        setBackupMessage('File di backup non valido: nessun computo riconosciuto.');
        return;
      }

      for (const project of valid) {
        const restored: Project = {
          ...project,
          userId: currentUser.uid,
          createdBy: currentUser.email || project.createdBy,
          lastModified: Date.now(),
        };
        restored.priceBooks = await externalizePriceBooks(restored.id, restored.priceBooks || []);
        await saveProject(restored);
      }

      await loadProjects();
      setBackupMessage(`Ripristinati ${valid.length} ${valid.length === 1 ? 'computo' : 'computi'} dal backup.`);
    } catch (error) {
      console.error('Errore ripristino backup:', error);
      setBackupMessage('Errore durante il ripristino del backup. Verifica che il file JSON sia valido.');
    }
  };

  const handleDuplicateProject = async (project: Project, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!currentUser) return;

    try {
      const copy: Project = JSON.parse(JSON.stringify(project));
      copy.id = makeProjectId();
      copy.name = `${project.name} (copia)`;
      copy.userId = currentUser.uid;
      copy.createdBy = currentUser.email || project.createdBy;
      copy.lastModified = Date.now();
      delete copy.collaborators;
      delete copy.memberPermissions;
      delete copy.sharedWithEmails;

      copy.priceBooks = await duplicateProjectPriceBooks(project.id, copy.id, project.priceBooks || []);

      await saveProject(appendAuditEvent(copy, currentUser.email || 'sistema', 'project.duplicated', `Copia di "${project.name}"`));
      await loadProjects();
      setBackupMessage(`Computo duplicato: "${copy.name}".`);
    } catch (error) {
      console.error('Errore duplicazione computo:', error);
    }
  };

  const openEditProject = (p: Project) => {
    setProjectToEdit(p);
    setEditProjectName(p.name);
    setEditProjectDesc(p.description || '');
  };

  const handleEditProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectToEdit || !editProjectName.trim()) return;
    const updatedProject: Project = appendAuditEvent(
      {
        ...projectToEdit,
        name: editProjectName.trim(),
        description: editProjectDesc.trim(),
        lastModified: Date.now(),
      },
      currentUser?.email || 'sistema',
      'project.updated',
      'Nome o descrizione aggiornati',
    );
    try {
      await saveProject(updatedProject);
      setProjects(prev => prev.map(p => p.id === updatedProject.id ? updatedProject : p));
      setSelectedProject(prev => prev && prev.id === updatedProject.id ? updatedProject : prev);
      setProjectToEdit(null);
    } catch (err) {
      console.error("Errore modifica computo:", err);
    }
  };

  const confirmDeleteProject = async () => {
    if (!projectToDelete || !currentUser) return;
    const project = projects.find(item => item.id === projectToDelete);
    if (!project) {
      setProjectToDelete(null);
      return;
    }

    try {
      const trashed = appendAuditEvent(
        softDeleteProject(project),
        currentUser.email || 'sistema',
        'project.deleted',
        'Spostato nel cestino',
      );
      await saveProject(trashed);
      await loadProjects();
      setBackupMessage(`"${project.name}" spostato nel cestino.`);
    } catch (err) {
      console.error("Errore spostamento nel cestino:", err);
    } finally {
      setProjectToDelete(null);
    }
  };

  const confirmPurgeProject = async () => {
    if (!projectToPurge) return;
    try {
      await deleteProject(projectToPurge);
      await Promise.allSettled([
        deleteProjectAttachments(projectToPurge),
        deleteProjectVersions(projectToPurge),
        deleteProjectPriceBooks(projectToPurge),
      ]);
      await loadProjects();
    } catch (err) {
      console.error("Errore eliminazione definitiva:", err);
    } finally {
      setProjectToPurge(null);
    }
  };

  const handleRestoreProject = async (project: Project) => {
    if (!currentUser) return;
    try {
      const restored = appendAuditEvent(
        restoreProject(project),
        currentUser.email || 'sistema',
        'project.restored',
        'Ripristinato dal cestino',
      );
      await saveProject(restored);
      await loadProjects();
      setBackupMessage(`"${project.name}" ripristinato.`);
    } catch (error) {
      console.error('Errore ripristino computo:', error);
    }
  };

  const handleSaveAsTemplate = async (project: Project, e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (!currentUser) return;
    try {
      const template = createTemplateFromProject(
        project,
        { uid: currentUser.uid, email: currentUser.email || 'sistema' },
        `${project.name} (modello)`,
        [],
      );
      template.priceBooks = await duplicateProjectPriceBooks(project.id, template.id, project.priceBooks || []);
      await saveProject(appendAuditEvent(template, currentUser.email || 'sistema', 'template.created', `Modello da "${project.name}"`));
      await loadProjects();
      setProjectView('templates');
      setBackupMessage(`Modello creato da "${project.name}".`);
    } catch (error) {
      console.error('Errore creazione modello:', error);
    }
  };

  const handleUseTemplate = (template: Project, e?: React.MouseEvent) => {
    e?.stopPropagation();
    setNewProjectTemplateId(template.id);
    setNewProjectName(template.name.replace(/\s*\(modello\)$/i, '') + ' (copia)');
    setNewProjectDesc(template.description || '');
    setShowNewProjectModal(true);
  };

  const handleSearchOpenProject = (projectId: string, nodeId?: string, itemId?: string) => {
    const project = projects.find(item => item.id === projectId);
    if (!project) return;
    if (isTemplate(project)) {
      setProjectView('templates');
      setProjectQuery(project.name);
      return;
    }
    setEditorTarget(nodeId || itemId ? { projectId, nodeId, itemId } : null);
    setSelectedProject(project);
    setViewState(ViewState.EDITOR);
  };

  const handleInstallApp = async () => {
    if (!installPrompt) return;
    try {
      await installPrompt.prompt();
    } catch (err) {
      console.warn('Installazione PWA non riuscita:', err);
    } finally {
      setInstallPrompt(null);
    }
  };

  const handleDeleteProject = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setProjectToDelete(id);
  };

  const handleLogout = async () => {
    try {
      await signOut();
      setViewState(ViewState.LOGIN);
    } catch (error) {
      console.error("Error signing out:", error);
    }
  };

  const isOwnerOfProject = (project: Project) =>
    project.userId === currentUser?.uid
    || (project.createdBy || '').toLowerCase() === (currentUser?.email || '').toLowerCase();

  const activeProjects = projects.filter(project => isRegularProject(project) && !isDeleted(project));
  const templateProjects = projects.filter(project => isTemplate(project) && !isDeleted(project));
  const trashedProjects = projects.filter(project => isDeleted(project) && isOwnerOfProject(project));
  const libraryProjects = projects.filter(project => isPriceBookLibrary(project) && !isDeleted(project));

  const viewProjects = projectView === 'templates'
    ? templateProjects
    : projectView === 'trash'
      ? trashedProjects
      : activeProjects;

  const visibleProjects = viewProjects
    .filter(project => {
      const query = projectQuery.trim().toLowerCase();
      if (!query) return true;
      return `${project.name} ${project.description || ''}`.toLowerCase().includes(query);
    })
    .sort((a, b) => {
      if (projectSort === 'name') return a.name.localeCompare(b.name, 'it');
      return (b.lastModified || 0) - (a.lastModified || 0);
    });

  const notificationCount = collectNotifications(activeProjects).length;

  if (offerToken) {
    return (
      <React.Suspense fallback={<div className="flex min-h-screen items-center justify-center bg-slate-100"><Loader2 className="animate-spin text-emerald-600" size={36} /></div>}>
        <SupplierOfferPage token={offerToken} />
      </React.Suspense>
    );
  }

  if (passwordRecovery) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-100 via-slate-50 to-emerald-50 p-4 sm:p-6">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl shadow-slate-200/60 sm:p-8">
          <div className="mb-6 flex items-center gap-3">
            <img
              src={`${import.meta.env.BASE_URL}brand/stimia-badge.png`}
              alt="Stimia"
              className="h-12 w-12 shrink-0 rounded-xl shadow-sm"
              width={48}
              height={48}
            />
            <div className="min-w-0">
              <h1 className="text-xl font-bold tracking-tight text-slate-900">Nuova password</h1>
              <p className="text-xs text-slate-500">Imposta una password per il tuo account</p>
            </div>
          </div>

          {resetDone ? (
            <>
              <div className="mb-5 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
                Password aggiornata. Ora puoi usare l’app.
              </div>
              <button onClick={() => setPasswordRecovery(false)} className="btn btn-primary h-11 w-full">
                Vai all’app
              </button>
            </>
          ) : (
            <form onSubmit={handleResetPassword} className="space-y-4">
              {resetMessage && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">{resetMessage}</div>
              )}
              <div>
                <label htmlFor="reset-password" className="mb-1.5 block text-xs font-semibold text-slate-700">Nuova password</label>
                <input
                  id="reset-password"
                  type="password"
                  value={resetPasswordValue}
                  onChange={event => setResetPasswordValue(event.target.value)}
                  className="field"
                  autoComplete="new-password"
                  minLength={6}
                  required
                />
              </div>
              <div>
                <label htmlFor="reset-password-confirm" className="mb-1.5 block text-xs font-semibold text-slate-700">Ripeti la password</label>
                <input
                  id="reset-password-confirm"
                  type="password"
                  value={resetPasswordConfirm}
                  onChange={event => setResetPasswordConfirm(event.target.value)}
                  className="field"
                  autoComplete="new-password"
                  minLength={6}
                  required
                />
              </div>
              <button type="submit" disabled={resetBusy} className="btn btn-primary h-11 w-full text-sm">
                {resetBusy ? <Loader2 className="animate-spin" size={18} /> : <LogIn size={18} />}
                Salva password
              </button>
              <button
                type="button"
                onClick={() => setPasswordRecovery(false)}
                className="w-full text-center text-xs font-semibold text-slate-500 hover:text-slate-700 hover:underline"
              >
                Annulla
              </button>
            </form>
          )}
        </div>
      </main>
    );
  }

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100">
        <Loader2 className="animate-spin text-emerald-600" size={40} />
      </div>
    );
  }

  if (mfaChallenge) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-100 via-slate-50 to-emerald-50 p-4 sm:p-6">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl shadow-slate-200/60 sm:p-8">
          <div className="mb-6 flex items-center gap-3">
            <img
              src={`${import.meta.env.BASE_URL}brand/stimia-badge.png`}
              alt="Stimia"
              className="h-12 w-12 shrink-0 rounded-xl shadow-sm"
            />
            <div className="min-w-0">
              <h1 className="text-xl font-bold tracking-tight text-slate-900">Verifica in due passaggi</h1>
              <p className="text-xs text-slate-500">{currentUser?.email}</p>
            </div>
          </div>

          <p className="mb-5 text-sm text-slate-600">
            Inserisci il codice a 6 cifre generato dalla tua app authenticator.
          </p>

          {mfaError && (
            <div className="mb-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              <AlertCircle size={16} className="shrink-0 text-red-600" />
              <span>{mfaError}</span>
            </div>
          )}

          <form onSubmit={handleMfaVerify} className="space-y-4">
            <input
              value={mfaCode}
              onChange={event => setMfaCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
              className="field text-center font-mono text-2xl tracking-[0.5em]"
              placeholder="000000"
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              aria-label="Codice di verifica a 6 cifre"
            />
            <button type="submit" disabled={mfaBusy || mfaCode.length !== 6} className="btn btn-primary h-11 w-full text-sm">
              {mfaBusy ? <Loader2 className="animate-spin" size={18} /> : <ShieldCheck size={18} />}
              Verifica
            </button>
          </form>

          <button type="button" onClick={handleMfaCancel} className="mt-4 w-full text-xs font-semibold text-slate-500 hover:text-slate-700">
            Annulla e torna al login
          </button>
        </div>
      </main>
    );
  }

  if (viewState === ViewState.LOGIN) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-100 via-slate-50 to-emerald-50 p-4 sm:p-6">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl shadow-slate-200/60 sm:p-8">
          <div className="mb-6">
            <img
              src={`${import.meta.env.BASE_URL}brand/stimia-lockup.png`}
              alt="Stimia"
              className="h-12 w-auto"
              width={146}
              height={48}
            />
            <p className="mt-2 text-xs text-slate-500">Computi metrici e contabilità lavori</p>
          </div>

          <p className="mb-5 text-sm text-slate-500">
            {SUPABASE_MODE
              ? 'Accedi ai tuoi computi salvati sul database SQL'
              : 'Modalità locale — i dati restano su questo browser'}
          </p>

          {!SUPABASE_MODE && (
            <div className="mb-5 flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
              <HardDrive size={16} className="mt-0.5 shrink-0 text-slate-400" />
              <span>
                Nessun dato viene inviato al cloud. Puoi accedere con qualsiasi email e una password di almeno 6 caratteri.
              </span>
            </div>
          )}
          
          {authError && (
            <div className="mb-5 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              <AlertCircle size={16} className="shrink-0 text-red-600" />
              <span>{authError}</span>
            </div>
          )}

          <form onSubmit={handleEmailAuth} className="space-y-4">
            <div>
              <label htmlFor="login-email" className="mb-1.5 block text-xs font-semibold text-slate-700">Email</label>
              <input 
                id="login-email"
                type="email" 
                value={email}
                onChange={e => setEmail(e.target.value)}
                className="field"
                placeholder="nome@email.it"
                autoComplete="email"
                required
              />
            </div>
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label htmlFor="login-password" className="block text-xs font-semibold text-slate-700">Password</label>
                {!isRegistering && SUPABASE_MODE && (
                  <button
                    type="button"
                    onClick={() => { setShowForgotModal(true); setForgotSent(false); setForgotError(null); setAuthError(null); }}
                    className="text-[11px] font-semibold text-emerald-700 hover:underline"
                  >
                    Password dimenticata?
                  </button>
                )}
              </div>
              <input 
                id="login-password"
                type="password" 
                value={password}
                onChange={e => setPassword(e.target.value)}
                className="field"
                autoComplete={isRegistering ? 'new-password' : 'current-password'}
                required
                minLength={6}
              />
            </div>
            <button disabled={loading} type="submit" className="btn btn-primary h-11 w-full text-sm">
              {loading ? <Loader2 className="animate-spin" size={18} /> : <LogIn size={18} />}
              {isRegistering ? 'Registrati' : 'Accedi'}
            </button>
          </form>

          <div className="mt-4 text-center">
            <button 
              type="button" 
              onClick={() => { setIsRegistering(!isRegistering); setAuthError(null); }} 
              className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 hover:underline"
            >
              {isRegistering ? 'Hai già un account? Accedi' : 'Non hai un account? Registrati'}
            </button>
          </div>
          
          {googleAuthAvailable && (
            <>
              <div className="relative my-6">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-slate-200"></div>
                </div>
                <div className="relative flex justify-center text-xs">
                  <span className="bg-white px-2 text-slate-600">Oppure</span>
                </div>
              </div>

              <div className="space-y-4">
                <button type="button" disabled={loading} onClick={handleGoogleLogin} className="btn btn-neutral h-11 w-full text-sm">
                  {!SUPABASE_MODE ? (
                    <HardDrive size={18} className="text-slate-500" />
                  ) : (
                    <svg className="h-5 w-5" viewBox="0 0 24 24">
                      <path fill="currentColor" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                      <path fill="none" d="M1 1h22v22H1z" />
                    </svg>
                  )}
                  {!SUPABASE_MODE ? 'Accedi come utente demo' : 'Accedi con Google'}
                </button>
              </div>
            </>
          )}
        </div>

        {showForgotModal && (
          <DialogOverlay
            onClose={() => setShowForgotModal(false)}
            label="Recupera password"
            className="fixed inset-0 z-[160] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm"
          >
            <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
              <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
                <h3 className="text-base font-bold text-slate-900">Recupera password</h3>
                <button
                  type="button"
                  onClick={() => setShowForgotModal(false)}
                  className="btn btn-ghost btn-icon"
                  aria-label="Chiudi"
                >
                  <X size={18} />
                </button>
              </div>
              <div className="p-4 sm:p-5">
                {forgotSent ? (
                  <>
                    <p className="mb-4 text-sm text-slate-600">
                      Se l’indirizzo <b>{email}</b> è registrato, riceverai un’email con il link per
                      impostare una nuova password. Controlla anche lo spam.
                    </p>
                    <button onClick={() => setShowForgotModal(false)} className="btn btn-primary w-full">
                      Chiudi
                    </button>
                  </>
                ) : (
                  <form onSubmit={handleForgotPassword} className="space-y-4">
                    <p className="text-sm text-slate-500">
                      Inserisci la tua email: ti invieremo un link per reimpostare la password.
                    </p>
                    {forgotError && (
                      <div className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">
                        {forgotError}
                      </div>
                    )}
                    <div>
                      <label htmlFor="forgot-email" className="mb-1.5 block text-xs font-semibold text-slate-700">Email</label>
                      <input
                        id="forgot-email"
                        type="email"
                        value={email}
                        onChange={event => setEmail(event.target.value)}
                        className="field"
                        placeholder="nome@email.it"
                        autoComplete="email"
                        required
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <button type="button" onClick={() => setShowForgotModal(false)} className="btn btn-neutral">
                        Annulla
                      </button>
                      <button type="submit" disabled={forgotBusy} className="btn btn-primary">
                        {forgotBusy ? <Loader2 className="animate-spin" size={16} /> : <LogIn size={16} />}
                        Invia link
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </div>
          </DialogOverlay>
        )}
      </main>
    );
  }

  if (viewState === ViewState.DASHBOARD) {
    return (
      <div className="min-h-screen bg-slate-100">
        <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
               <img
                 src={`${import.meta.env.BASE_URL}brand/stimia-badge.png`}
                 alt="Stimia"
                 className="h-10 w-10 shrink-0 rounded-xl shadow-sm"
                 width={40}
                 height={40}
               />
               <div className="min-w-0">
                 <h1 className="truncate text-lg font-bold tracking-tight text-slate-900">I miei computi</h1>
                 <p className="hidden text-xs text-slate-500 sm:block">Panoramica progetti e collaborazioni</p>
               </div>
            </div>
            <div className="flex items-center gap-2 sm:gap-3">
              <button onClick={() => setShowCommandPalette(true)} className="btn btn-neutral" title="Cerca in tutta l'app (Ctrl+K)" aria-label="Cerca in tutta l'app">
                <Search size={16} /> <span className="hidden sm:inline">Cerca</span>
                <kbd className="ml-1 hidden rounded border border-slate-200 bg-slate-50 px-1 py-0.5 text-[9px] text-slate-500 lg:inline">Ctrl K</kbd>
              </button>
              <button onClick={() => setShowNotifications(true)} className="btn btn-neutral relative" title="Notifiche e scadenze" aria-label={`Notifiche e scadenze${notificationCount ? `: ${notificationCount}` : ''}`}>
                <Bell size={16} />
                {notificationCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 text-[9px] font-bold text-white">
                    {notificationCount > 9 ? '9+' : notificationCount}
                  </span>
                )}
              </button>
              {SUPABASE_MODE && (
                <SyncStatusBadge
                  projects={activeProjects}
                  onOpenProject={(projectId) => {
                    const project = projects.find(item => item.id === projectId);
                    if (project) {
                      setEditorTarget(null);
                      setSelectedProject(project);
                      setViewState(ViewState.EDITOR);
                    }
                  }}
                />
              )}
              {!SUPABASE_MODE && (
                <span className="hidden items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-600 sm:inline-flex" title="Dati salvati solo in questo browser">
                  <HardDrive size={12} /> Locale
                </span>
              )}
              {!isOnline && !SUPABASE_MODE && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-700" title="Le modifiche restano in coda e verranno sincronizzate al ritorno online">
                  <WifiOff size={12} /> Offline
                </span>
              )}
              {installPrompt && (
                <button onClick={handleInstallApp} className="btn btn-neutral" title="Installa Stimia sul dispositivo">
                  <Smartphone size={16} /> <span className="hidden sm:inline">Installa</span>
                </button>
              )}
              <span className="hidden max-w-[220px] truncate text-xs text-slate-500 md:inline">Utente: <b className="text-slate-700">{currentUser?.email}</b></span>
              <button onClick={handleExportBackup} className="btn btn-neutral" title="Esporta un backup completo (progetti, prezzari, allegati, versioni)" aria-label="Esporta backup">
                <Download size={16} /> <span className="hidden sm:inline">Backup</span>
              </button>
              <button onClick={() => backupInputRef.current?.click()} className="btn btn-neutral" title="Ripristina da un backup ZIP o JSON" aria-label="Ripristina da backup">
                <Upload size={16} /> <span className="hidden sm:inline">Ripristina</span>
              </button>
              <input ref={backupInputRef} type="file" accept=".json,.zip,application/json,application/zip" className="hidden" onChange={handleImportBackup} />
              <button onClick={() => setShowAccountModal(true)} className="btn btn-neutral" title="Account, password e sicurezza" aria-label="Account">
                <UserRound size={16} /> <span className="hidden sm:inline">Account</span>
              </button>
              <button onClick={handleLogout} className="btn btn-neutral">Esci</button>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
          {schemaWarning && (
            <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-xs text-amber-900">
              <b>Database non aggiornato.</b> {schemaWarning}{' '}
              Applica la migrazione <code className="font-mono">20261205_priority_features.sql</code>.
            </div>
          )}
          {backupMessage && (
            <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs text-emerald-800">
              <span>{backupMessage}</span>
              <button onClick={() => setBackupMessage(null)} className="text-emerald-700 hover:text-emerald-900" aria-label="Chiudi messaggio"><X size={14} /></button>
            </div>
          )}
          {loading ? (
             <div className="flex justify-center p-12"><Loader2 className="animate-spin text-emerald-600" size={40} /></div>
          ) : (
            <>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
                  <button
                    type="button"
                    onClick={() => setProjectView('active')}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${projectView === 'active' ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
                  >
                    Computi <span className="ml-1 opacity-80">{activeProjects.length}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setProjectView('templates')}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${projectView === 'templates' ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
                  >
                    <LayoutTemplate size={13} className="mr-1 inline" /> Modelli <span className="ml-1 opacity-80">{templateProjects.length}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setProjectView('trash')}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${projectView === 'trash' ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
                  >
                    <Archive size={13} className="mr-1 inline" /> Cestino <span className="ml-1 opacity-80">{trashedProjects.length}</span>
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-600">
                    {visibleProjects.length}{projectQuery.trim() ? ` di ${viewProjects.length}` : ''} {viewProjects.length === 1 ? 'elemento' : 'elementi'}
                  </span>
                  <button onClick={() => setShowLibraryModal(true)} className="btn btn-neutral">
                    <BookOpen size={15} /> <span className="hidden sm:inline">Libreria prezzari</span>
                    {libraryProjects.length > 0 && <span className="ml-1 text-[10px] opacity-70">{libraryProjects.length}</span>}
                  </button>
                </div>
              </div>

              <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center">
                <div className="relative flex-1">
                  <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    value={projectQuery}
                    onChange={event => setProjectQuery(event.target.value)}
                    className="field pl-9"
                    placeholder="Cerca per nome o descrizione…"
                    aria-label="Cerca computi"
                  />
                </div>
                <select
                  value={projectSort}
                  onChange={event => setProjectSort(event.target.value as 'recent' | 'name')}
                  className="field sm:w-52"
                  aria-label="Ordina computi"
                >
                  <option value="recent">Più recenti</option>
                  <option value="name">Nome A–Z</option>
                </select>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                {projectView === 'active' && (
                  <button
                    onClick={() => { setNewProjectTemplateId(''); setShowNewProjectModal(true); }}
                    className="group flex min-h-[170px] flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-white/60 p-6 text-slate-500 transition-colors hover:border-emerald-400 hover:bg-emerald-50/50 hover:text-emerald-700"
                  >
                    <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500 transition-colors group-hover:bg-white group-hover:text-emerald-600">
                      <Plus size={24} />
                    </div>
                    <span className="text-sm font-semibold">Nuovo Computo</span>
                    <span className="mt-1 text-xs text-slate-600">Crea un nuovo progetto</span>
                  </button>
                )}

                {projectView === 'active' && visibleProjects.map(p => {
                  const isOwner = isOwnerOfProject(p);
                  const cardPerms = permissionsForProject(p, currentUser || { uid: '', email: '' });
                  const canEditProject = isOwner || cardPerms.canWrite;

                  return (
                  <div 
                    key={p.id} 
                    className="group relative flex cursor-pointer flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition-all hover:border-emerald-200 hover:shadow-md"
                  >
                    <button
                      type="button"
                      onClick={() => { setEditorTarget(null); setSelectedProject(p); setViewState(ViewState.EDITOR); }}
                      aria-label={`Apri il computo ${p.name}`}
                      className="absolute inset-0 z-10 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2"
                    />
                    <div className="mb-3 flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600"><FolderOpen size={18} /></div>
                        {!isOwner && <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-500">Condiviso</span>}
                      </div>
                      <div className="relative z-20 flex items-center gap-0.5 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100">
                        {canEditProject && (
                            <button onClick={(e) => handleDuplicateProject(p, e)} className="btn btn-ghost btn-icon" title="Duplica computo">
                                <Copy size={16} />
                            </button>
                        )}
                        {canEditProject && (
                            <button onClick={(e) => handleSaveAsTemplate(p, e)} className="btn btn-ghost btn-icon" title="Salva come modello">
                                <LayoutTemplate size={16} />
                            </button>
                        )}
                        {canEditProject && (
                            <button onClick={(e) => { e.stopPropagation(); openEditProject(p); }} className="btn btn-ghost btn-icon" title="Modifica nome e descrizione">
                                <Pencil size={16} />
                            </button>
                        )}
                        {isOwner && (
                            <button onClick={(e) => { e.stopPropagation(); setShareProject(p); }} className="btn btn-ghost btn-icon" title="Condividi e Gestisci Team">
                                <Users size={17} />
                            </button>
                        )}
                        {isOwner && <button onClick={(e) => handleDeleteProject(p.id, e)} className="btn btn-ghost btn-icon hover:!text-red-600" title="Sposta nel cestino"><Trash2 size={17} /></button>}
                      </div>
                    </div>
                    <h3 className="mb-1 truncate text-base font-bold text-slate-900">{p.name}</h3>
                    <p className="mb-4 line-clamp-2 min-h-[2.5rem] text-sm text-slate-500">{p.description || "Nessuna descrizione"}</p>
                    <div className="mt-auto text-[11px] text-slate-500">Ultima modifica: {new Date(p.lastModified).toLocaleString()}</div>
                  </div>
                  );
                })}

                {projectView === 'templates' && visibleProjects.map(p => {
                  const isOwner = isOwnerOfProject(p);
                  return (
                    <div key={p.id} className="group relative flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition-all hover:border-emerald-200 hover:shadow-md">
                      <div className="mb-3 flex items-start justify-between gap-2">
                        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-violet-50 text-violet-600"><LayoutTemplate size={18} /></div>
                        <div className="flex items-center gap-0.5">
                          <button onClick={(e) => handleUseTemplate(p, e)} className="btn btn-primary" title="Crea un computo da questo modello">
                            <Plus size={15} /> Crea computo
                          </button>
                          {isOwner && (
                            <button onClick={(e) => { e.stopPropagation(); setShareProject(p); }} className="btn btn-ghost btn-icon" title="Condividi modello">
                              <Users size={16} />
                            </button>
                          )}
                          {isOwner && (
                            <button onClick={(e) => handleDeleteProject(p.id, e)} className="btn btn-ghost btn-icon hover:!text-red-600" title="Sposta nel cestino">
                              <Trash2 size={16} />
                            </button>
                          )}
                        </div>
                      </div>
                      <h3 className="mb-1 truncate text-base font-bold text-slate-900">{p.name}</h3>
                      <p className="mb-4 line-clamp-2 min-h-[2.5rem] text-sm text-slate-500">{p.description || 'Modello di computo'}</p>
                      <div className="mt-auto text-[11px] text-slate-500">Modello · {new Date(p.lastModified).toLocaleDateString('it-IT')}</div>
                    </div>
                  );
                })}

                {projectView === 'trash' && visibleProjects.map(p => (
                  <div key={p.id} className="flex flex-col rounded-xl border border-amber-200 bg-amber-50/50 p-5 shadow-sm">
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-100 text-amber-700"><Archive size={18} /></div>
                      <div className="flex items-center gap-1">
                        <button onClick={() => handleRestoreProject(p)} className="btn btn-neutral" title="Ripristina computo">
                          <RotateCcw size={15} /> Ripristina
                        </button>
                        <button onClick={() => setProjectToPurge(p.id)} className="btn btn-ghost btn-icon hover:!text-red-600" title="Elimina definitivamente">
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </div>
                    <h3 className="mb-1 truncate text-base font-bold text-slate-900">{p.name}</h3>
                    <p className="mb-4 line-clamp-2 min-h-[2.5rem] text-sm text-slate-500">{p.description || 'Nessuna descrizione'}</p>
                    <div className="mt-auto text-[11px] text-amber-800">
                      Nel cestino dal {p.deletedAt ? new Date(p.deletedAt).toLocaleDateString('it-IT') : '-'}
                    </div>
                  </div>
                ))}

                {visibleProjects.length === 0 && projectView !== 'active' && (
                  <div className="col-span-full rounded-xl border border-dashed border-slate-300 bg-white/60 p-8 text-center text-sm text-slate-500">
                    {projectView === 'templates' ? 'Nessun modello. Salva un computo come modello dalle azioni della card.' : 'Il cestino è vuoto.'}
                  </div>
                )}
              </div>
            </>
          )}
        </main>

        {showNewProjectModal && (
          <DialogOverlay
            onClose={() => setShowNewProjectModal(false)}
            labelledBy="new-project-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
          >
            <div className="flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
              <div className="flex items-center justify-between border-b border-slate-200 p-4">
                <h3 id="new-project-title" className="text-base font-bold text-slate-900">Nuovo Computo</h3>
                <button onClick={() => setShowNewProjectModal(false)} className="btn btn-ghost btn-icon" title="Chiudi" aria-label="Chiudi"><X size={18} /></button>
              </div>
              <form onSubmit={handleCreateProject} className="space-y-4 overflow-y-auto p-4 sm:p-5">
                <div>
                  <label htmlFor="new-project-name" className="mb-1.5 block text-xs font-semibold text-slate-700">Nome Progetto</label>
                  <input id="new-project-name" autoFocus type="text" value={newProjectName} onChange={e => setNewProjectName(e.target.value)} className="field" required />
                </div>
                <div>
                  <label htmlFor="new-project-template" className="mb-1.5 block text-xs font-semibold text-slate-700">Modello di partenza</label>
                  <select
                    id="new-project-template"
                    value={newProjectTemplateId}
                    onChange={event => {
                      const id = event.target.value;
                      setNewProjectTemplateId(id);
                      const template = templateProjects.find(item => item.id === id);
                      if (template) {
                        setNewProjectName(template.name.replace(/\s*\(modello\)$/i, '') + ' (copia)');
                        setNewProjectDesc(template.description || '');
                      }
                    }}
                    className="field"
                  >
                    <option value="">Computo vuoto</option>
                    {templateProjects.map(template => (
                      <option key={template.id} value={template.id}>{template.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="new-project-description" className="mb-1.5 block text-xs font-semibold text-slate-700">Descrizione</label>
                  <textarea id="new-project-description" value={newProjectDesc} onChange={e => setNewProjectDesc(e.target.value)} className="field h-24 resize-none" />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setShowNewProjectModal(false)} className="btn btn-neutral">Annulla</button>
                  <button type="submit" className="btn btn-primary">Crea</button>
                </div>
              </form>
            </div>
          </DialogOverlay>
        )}

        {projectToDelete && (
          <DialogOverlay
            onClose={() => setProjectToDelete(null)}
            labelledBy="delete-project-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
          >
            <div className="w-full max-w-md overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
              <div className="flex items-center justify-between border-b border-slate-200 p-4">
                <h3 id="delete-project-title" className="text-base font-bold text-amber-700">Sposta nel cestino</h3>
                <button onClick={() => setProjectToDelete(null)} className="btn btn-ghost btn-icon" title="Chiudi" aria-label="Chiudi"><X size={18} /></button>
              </div>
              <div className="space-y-4 p-4 sm:p-5">
                <p className="text-sm text-slate-600">
                  Il computo verrà spostato nel cestino e potrà essere ripristinato dalla scheda Cestino.
                  Allegati e versioni restano disponibili fino all’eliminazione definitiva.
                </p>
                <div className="flex justify-end gap-2 pt-2">
                  <button onClick={() => setProjectToDelete(null)} className="btn btn-neutral">Annulla</button>
                  <button onClick={confirmDeleteProject} className="btn bg-amber-600 text-white hover:bg-amber-700">Sposta nel cestino</button>
                </div>
              </div>
            </div>
          </DialogOverlay>
        )}

        {projectToPurge && (
          <DialogOverlay
            onClose={() => setProjectToPurge(null)}
            labelledBy="purge-project-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
          >
            <div className="w-full max-w-md overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
              <div className="flex items-center justify-between border-b border-slate-200 p-4">
                <h3 id="purge-project-title" className="text-base font-bold text-red-600">Eliminazione definitiva</h3>
                <button onClick={() => setProjectToPurge(null)} className="btn btn-ghost btn-icon" title="Chiudi" aria-label="Chiudi"><X size={18} /></button>
              </div>
              <div className="space-y-4 p-4 sm:p-5">
                <p className="text-sm text-slate-600">
                  Il computo, i suoi allegati e la cronologia versioni verranno eliminati definitivamente.
                  Questa operazione non può essere annullata.
                </p>
                <div className="flex justify-end gap-2 pt-2">
                  <button onClick={() => setProjectToPurge(null)} className="btn btn-neutral">Annulla</button>
                  <button onClick={confirmPurgeProject} className="btn bg-red-600 text-white hover:bg-red-700">Elimina definitivamente</button>
                </div>
              </div>
            </div>
          </DialogOverlay>
        )}

        {showLibraryModal && currentUser && (
          <React.Suspense fallback={null}>
            <PriceBookLibraryModal
              projects={projects}
              currentUser={{ uid: currentUser.uid, email: currentUser.email || '' }}
              onClose={() => setShowLibraryModal(false)}
              onSaveProject={async (project) => {
                await saveProject(project);
                await loadProjects();
              }}
              onShareProject={(project) => setShareProject(project)}
            />
          </React.Suspense>
        )}

        {projectToEdit && (
          <DialogOverlay
            onClose={() => setProjectToEdit(null)}
            labelledBy="edit-project-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
          >
            <div className="flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
              <div className="flex items-center justify-between border-b border-slate-200 p-4">
                <div className="flex items-center gap-2">
                  <Pencil size={17} className="text-emerald-600" />
                  <h3 id="edit-project-title" className="text-base font-bold text-slate-900">Modifica Computo</h3>
                </div>
                <button onClick={() => setProjectToEdit(null)} className="btn btn-ghost btn-icon" title="Chiudi" aria-label="Chiudi"><X size={18} /></button>
              </div>
              <form onSubmit={handleEditProject} className="space-y-4 overflow-y-auto p-4 sm:p-5">
                <div>
                  <label htmlFor="edit-project-name" className="mb-1.5 block text-xs font-semibold text-slate-700">Nome Progetto</label>
                  <input id="edit-project-name" autoFocus type="text" value={editProjectName} onChange={e => setEditProjectName(e.target.value)} className="field" required />
                </div>
                <div>
                  <label htmlFor="edit-project-description" className="mb-1.5 block text-xs font-semibold text-slate-700">Descrizione</label>
                  <textarea id="edit-project-description" value={editProjectDesc} onChange={e => setEditProjectDesc(e.target.value)} className="field h-24 resize-none" placeholder="Descrizione del computo" />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setProjectToEdit(null)} className="btn btn-neutral">Annulla</button>
                  <button type="submit" className="btn btn-primary">Salva modifiche</button>
                </div>
              </form>
            </div>
          </DialogOverlay>
        )}

        {shareProject && (
          <TeamManagementModal 
            project={shareProject} 
            currentUserEmail={currentUser?.email || ''} 
            onSave={async (updatedProject) => {
              try {
                const audited = appendAuditEvent(updatedProject, currentUser?.email || 'sistema', 'team.updated', 'Membri o permessi aggiornati');
                await saveProject(audited);
                setProjects(prev => prev.map(p => p.id === audited.id ? audited : p));
              } catch (err) {
                console.error("Errore salvataggio permessi:", err);
              }
            }} 
            onClose={() => setShareProject(null)} 
          />
        )}

        {showAccountModal && (
          <AccountModal
            email={currentUser?.email || ''}
            onClose={() => setShowAccountModal(false)}
            onSignedOut={() => {
              setShowAccountModal(false);
              setViewState(ViewState.LOGIN);
              setCurrentUser(null);
            }}
          />
        )}

        {showCommandPalette && (
          <React.Suspense fallback={null}>
            <CommandPalette
              projects={projects}
              onClose={() => setShowCommandPalette(false)}
              onOpenProject={handleSearchOpenProject}
            />
          </React.Suspense>
        )}

        {showNotifications && (
          <React.Suspense fallback={null}>
            <NotificationCenter
              projects={activeProjects}
              userEmail={currentUser?.email || ''}
              onClose={() => setShowNotifications(false)}
              onOpenProject={(projectId) => {
                const project = projects.find(item => item.id === projectId);
                if (project) {
                  setEditorTarget(null);
                  setSelectedProject(project);
                  setViewState(ViewState.EDITOR);
                }
              }}
            />
          </React.Suspense>
        )}
      </div>
    );
  }

  if (viewState === ViewState.EDITOR && selectedProject) {
    const emailLower = (currentUser?.email || '').toLowerCase();
    const isOwner = selectedProject.userId === currentUser?.uid || (selectedProject.createdBy || '').toLowerCase() === emailLower;
    const userRoleInCollab = selectedProject.collaborators?.[emailLower] ||
      Object.entries(selectedProject.collaborators || {}).find(([k]) => k.toLowerCase() === emailLower)?.[1];
    const memberPermission = findMemberPermission(selectedProject, emailLower);
    const isDittaRole = memberPermission?.role === 'ditta' || userRoleInCollab === 'ditta';
    const perms = permissionsForProject(selectedProject, currentUser || { uid: '', email: '' });
    const isReadOnly = !perms.canWrite && !perms.canEditSAL && !perms.canEditPriceBooks && !isDittaRole;

    const activeUserRole: 'owner' | 'editor' | 'viewer' | 'ditta' = isOwner
      ? 'owner'
      : isDittaRole
        ? 'ditta'
        : (userRoleInCollab || 'viewer');

    return (
      <React.Suspense
        fallback={
          <div className="flex h-screen items-center justify-center bg-slate-100">
            <Loader2 className="animate-spin text-emerald-600" size={40} />
          </div>
        }
      >
        <Editor 
          project={selectedProject} 
          currentUser={currentUser?.email || ''} 
          onClose={() => { setEditorTarget(null); setViewState(ViewState.DASHBOARD); }}
          isReadOnly={isReadOnly}
          userRole={activeUserRole}
          permissions={perms}
          initialNodeId={editorTarget?.projectId === selectedProject.id ? editorTarget.nodeId : undefined}
          initialItemId={editorTarget?.projectId === selectedProject.id ? editorTarget.itemId : undefined}
        />
      </React.Suspense>
    );
  }

  return null;
}
