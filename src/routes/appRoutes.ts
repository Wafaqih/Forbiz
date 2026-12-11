import { Router, type Response } from 'express';
import {
  requireAuth,
  resolveOptionalAuthUserFromRequest,
  type AuthRequest,
} from '../middleware/auth.ts';
import { clearSessionCookie, setSessionCookie } from '../lib/authSession.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import { isAppHttpError, isTransientDbError } from '../db/errors.ts';
import {
  importLegacyFirestoreDataDb,
  type LegacyImportPayload,
} from '../db/legacyImport.ts';
import {
  acceptTeamInviteDb,
  activateTeamInviteLinkDb,
  addMyPaymentMethodDb,
  addSocialAccountDb,
  authenticateWithIdentifierPasswordDb,
  createTeamInviteDb,
  createUserProfileDb,
  declineTeamInviteDb,
  deleteMyPaymentInfoDb,
  deleteMyPaymentMethodDb,
  deleteSocialAccountDb,
  deleteTeamInviteDb,
  disableTeamInviteLinkDb,
  downgradePartnerToMemberDb,
  getPaymentInfoForViewerDb,
  getPublicUserProfileDb,
  getTeamInviteByTokenDb,
  getUserByUid,
  instantRegisterUserDb,
  linkGoogleToAccountDb,
  listIncomingTeamInvitesDb,
  listJoinedTeamConnectionsDb,
  listMyPaymentMethodsDb,
  listMyTeamConnectionsDb,
  listSentTeamInvitesDb,
  listSocialAccountsDb,
  loginOrRegisterWithGoogleDb,
  promoteConnectionToPartnerDb,
  regenerateTeamInviteLinkDb,
  removeTeamConnectionDb,
  revokeTeamInviteDb,
  saveMyPaymentInfoDb,
  selectDisplayedPaymentMethodDb,
  setAccountPasswordDb,
  syncJoinedTeamConnectionsNameDb,
  updateAccountEmailDb,
  updateMyPaymentMethodDb,
  updateSocialAccountDb,
  updateUserAccountTypeDb,
  updateUserContactDb,
  updateUserThemePreferenceDb,
  updateUserVisibilityDb,
  updateUsernameDb,
  updateUserProfileNameDb,
} from '../db/usersAndTeams.ts';
import {
  addFormQuestionDb,
  closeFormDb,
  createDraftFormDb,
  createFormBatchDb,
  createFormFromSystemPresetDb,
  createFormFromTemplateDb,
  createFormTemplateDb,
  createFormTemplateFromFormDb,
  deleteFormQuestionDb,
  deleteFormSubmissionDb,
  deleteFormTemplateDb,
  deleteFormWithQuestionsDb,
  duplicateFormQuestionDb,
  getBatchGroupDb,
  getDashboardPerformanceSummaryDb,
  getFormByIdDb,
  getFormPrivateFeeDb,
  getFormSensitiveVaultMetaDb,
  getFormTemplateByIdDb,
  getSubmissionByIdDb,
  getSubmissionSensitiveFileForOwnerDb,
  getUserFormSubmissionCountDb,
  getUserRevisionSubmissionForFormDb,
  getUserStageProgressForFormDb,
  listFormQuestionsDb,
  listFormSubmissionsDb,
  listSensitiveFileAccessLogsDb,
  listUserFormTemplatesDb,
  listUserFormsDb,
  listUserSubmissionsDb,
  publishFormDb,
  recordSensitiveFileAccessLogDb,
  reorderFormQuestionsDb,
  resubmitRevisionDb,
  saveFormQuestionDb,
  setBatchGroupArchivedDb,
  setFormArchivedDb,
  setFormSensitiveVaultPasswordDb,
  submitFormResponseDb,
  importFormSubmissionsDb,
  updateBatchGroupTitleDb,
  updateFormApprovementDb,
  updateFormMetadataDb,
  updateFormPrivateFeeDb,
  updateFormResponseLimitDb,
  updateFormScheduleDb,
  updateFormTakeItemConfigDb,
  updateFormTemplateDb,
  bulkUpdateSubmissionApprovalDb,
  updateSubmissionApprovalDb,
  updateFormCustomConditionsDb,
  applySubmissionCustomConditionDb,
  verifyFormSensitiveVaultPasswordDb,
  distributeFormDb,
  listSharedFormsForUserDb,
  listFormDistributionsDb,
  deleteFormDistributionDb,
} from '../db/formsAndSubmissions.ts';
import {
  confirmAccountPasswordResetOtpDb,
  confirmVaultPasswordResetOtpDb,
  requestAccountPasswordResetOtpDb,
  requestVaultPasswordResetOtpDb,
} from '../db/passwordReset.ts';
import {
  addTakeItemsDb,
  authorizeRealtimeTopicsDb,
  createRecapDb,
  createTakeItemListDb,
  deleteRecapRecordDb,
  deleteTakeItemDb,
  deleteTakeItemListWithItemsDb,
  disableLiveSheetShareDb,
  enableLiveSheetShareDb,
  getLiveSheetSecretDb,
  getPendingRecapShareCountDb,
  getRecapByIdDb,
  getSharedBatchGroupDb,
  getSharedFormDb,
  getSharedFormQuestionsDb,
  getSharedFormSubmissionsDb,
  getSharedLiveSheetByTokenDb,
  getSharedTakeItemListDb,
  getSharedTakeItemsDb,
  getTakeItemListByIdDb,
  getUserEarningsSummaryDb,
  listIncomingRecapSharesDb,
  listOwnedRecapSharesDb,
  listTakeItemsDb,
  listUserRecapsDb,
  listUserTakeItemListsDb,
  pullRecapsIntoFinanceDb,
  resolveAuthorizedSharedSheet,
  ownerReleaseTakeItemDb,
  regenerateLiveSheetShareDb,
  registerLiveSheetViewerDb,
  releaseTakeItemDb,
  respondToRecapShareDb,
  revokeRecapShareDb,
  shareRecapToPartnersDb,
  takeItemFromListDb,
  updateLiveSheetShareAccessModeDb,
  updateRecapCompletionDb,
  updateRecapFeeConfigDb,
  updateRecapInFinanceDb,
  updateRecapPaymentStatusesDb,
  updateRecapShareCompletionDb,
  updateRecapShareFeeConfigDb,
  updateRecapShareInFinanceDb,
  updateRecapSharePaymentStatusesDb,
  updateRecapTitleDb,
  bulkUpdateSharedSubmissionApprovalDb,
  updateSharedSubmissionApprovalDb,
  applySharedSubmissionCustomConditionDb,
  updateTakeItemLabelDb,
  updateTakeItemListDb,
  updateTakeItemConfigDb,
  claimMultiTakeItemDb,
  releaseMultiTakeItemDb,
} from '../db/takeItemsAndRecaps.ts';
import {
  createPersonalPaymentDb,
  deletePersonalPaymentDb,
  listUserPersonalPaymentsDb,
  updatePersonalPaymentCompletionDb,
  updatePersonalPaymentDb,
  updatePersonalPaymentRecipientsDb,
} from '../db/personalPayments.ts';
import {
  deletePaymentProofDb,
  getPaymentProofFileForViewerDb,
  listPaymentProofsForSourceDb,
  listSharedPaymentProofsForUserDb,
  updatePaymentProofDb,
} from '../db/paymentProofs.ts';
import {
  listUserNotificationsDb,
  markAllNotificationsReadDb,
  markNotificationReadDb,
} from '../db/notifications.ts';
import {
  cancelSubmissionTargetDb,
  createSubmissionTargetDb,
  getMyFormSubmissionTargetStateDb,
  getSharedFormSubmissionTargetsDb,
  listFormSubmissionTargetsDb,
  listMySubmissionTargetsDb,
  listSubmissionTargetUserIdsForFormsDb,
  updateFormSubmissionTargetConfigDb,
  updateSubmissionTargetDb,
} from '../db/submissionTargets.ts';
import {
  checkStorageAndNotifyIfNeeded,
  collectStorageStatusSnapshot,
  deleteCloudinaryAssetsForForm,
  deleteCloudinaryAssetsForSubmission,
  isStorageAlertRecipientEmail,
} from '../lib/storageMonitor.ts';
import {
  checkUnlockRateLimit,
  clearUnlockRateLimit,
  createVaultUnlockToken,
  deleteSensitiveFilesForForm,
  deleteSensitiveFilesForSubmission,
  readAndDecryptSensitiveFile,
  recordUnlockFailure,
  verifyVaultUnlockToken,
} from '../lib/sensitiveVault.ts';
import {
  getMaintenanceStateDb,
  isMaintenanceAdminEmail,
  updateMaintenanceStateDb,
} from '../db/maintenance.ts';
import { broadcastTopics, registerSseClient } from '../realtime/sseHub.ts';
import { db, isDummyDbMode } from '../db/index.ts';
import { seedRecapAndFinanceDummyForUserDb } from '../db/dummySeed.ts';

function handleRouteError(res: Response, error: unknown, fallbackMessage: string) {
  if (isAppHttpError(error)) {
    res.status(error.status).json({ error: error.message, code: error.code });
    return;
  }
  if (isTransientDbError(error)) {
    console.warn(
      'Transient database connection error:',
      error instanceof Error ? error.message : error,
    );
    res.status(503).json({
      error: 'Koneksi database sedang disiapkan. Silakan coba sesaat lagi.',
      code: 'DB_UNAVAILABLE',
    });
    return;
  }
  console.error('API route error:', error);
  res.status(500).json({
    error: error instanceof Error && error.message ? error.message : fallbackMessage,
  });
}

async function resolveOptionalAuthUser(
  req: AuthRequest,
): Promise<{ uid: string; email: string; name?: string } | null> {
  return resolveOptionalAuthUserFromRequest(req);
}

async function resolveOptionalAuthUid(req: AuthRequest): Promise<string | undefined> {
  const user = await resolveOptionalAuthUser(req);
  return user?.uid;
}

export function createAppRoutes(): Router {
  const router = Router();

  // ==========================================================================
  // Auth & Session
  // ==========================================================================
  router.get('/auth/session', async (req: AuthRequest, res: Response) => {
    try {
      const authUser = await resolveOptionalAuthUser(req);
      if (!authUser) {
        res.json({ authenticated: false, profile: null });
        return;
      }
      const profile = await getUserByUid(authUser.uid);
      res.json({
        authenticated: Boolean(profile),
        profile: profile ?? null,
      });
    } catch (error) {
      handleRouteError(res, error, 'Gagal memeriksa sesi akun.');
    }
  });

  router.post('/auth/instant-register', async (req: AuthRequest, res: Response) => {
    try {
      const result = await instantRegisterUserDb(
        String(req.body?.name ?? req.body?.displayName ?? ''),
      );
      const sessionToken = setSessionCookie(
        res,
        req,
        result.profile.uid,
        result.tokenVersion,
      );
      res.json({ profile: result.profile, sessionToken });
    } catch (error) {
      handleRouteError(res, error, 'Gagal membuat akun baru.');
    }
  });

  router.post('/auth/login', async (req: AuthRequest, res: Response) => {
    try {
      const result = await authenticateWithIdentifierPasswordDb(
        String(req.body?.identifier ?? ''),
        String(req.body?.password ?? ''),
      );
      const sessionToken = setSessionCookie(
        res,
        req,
        result.profile.uid,
        result.tokenVersion,
      );
      res.json({ profile: result.profile, sessionToken });
    } catch (error) {
      handleRouteError(res, error, 'Gagal masuk ke akun.');
    }
  });

  router.post('/auth/google', async (req: AuthRequest, res: Response) => {
    try {
      const idToken =
        typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '';
      if (!idToken) {
        res.status(400).json({ error: 'Token Google wajib disertakan.' });
        return;
      }

      let decoded;
      try {
        decoded = await adminAuth.verifyIdToken(idToken);
      } catch (verifyErr) {
        console.error('Firebase verifyIdToken error in /auth/google:', verifyErr);
        res.status(401).json({ error: 'Verifikasi akun Google gagal atau sesi telah kedaluwarsa.' });
        return;
      }

      const result = await loginOrRegisterWithGoogleDb({
        googleUid: decoded.uid,
        email: decoded.email ?? '',
        emailVerified: Boolean(decoded.email_verified),
        name:
          (typeof req.body?.displayName === 'string' && req.body.displayName.trim()) ||
          (typeof decoded.name === 'string' ? decoded.name : ''),
        photoURL: typeof decoded.picture === 'string' ? decoded.picture : '',
      });

      const sessionToken = setSessionCookie(
        res,
        req,
        result.profile.uid,
        result.tokenVersion,
      );
      res.json({ profile: result.profile, isNewUser: result.isNewUser, sessionToken });
    } catch (error) {
      handleRouteError(res, error, 'Gagal masuk dengan akun Google.');
    }
  });

  router.post('/auth/logout', (req: AuthRequest, res: Response) => {
    clearSessionCookie(res, req);
    res.json({ ok: true });
  });

  router.post(
    '/auth/forgot-password/request',
    async (req: AuthRequest, res: Response) => {
      try {
        const requestIp =
          req.ip ||
          req.headers['x-forwarded-for']?.toString().split(',')[0]?.trim() ||
          '';
        const result = await requestAccountPasswordResetOtpDb({
          email: String(req.body?.email ?? ''),
          requestIp,
        });
        res.json(result);
      } catch (error) {
        handleRouteError(res, error, 'Gagal mengirim kode OTP pemulihan akun.');
      }
    },
  );

  router.post(
    '/auth/forgot-password/confirm',
    async (req: AuthRequest, res: Response) => {
      try {
        const requestIp =
          req.ip ||
          req.headers['x-forwarded-for']?.toString().split(',')[0]?.trim() ||
          '';
        const result = await confirmAccountPasswordResetOtpDb({
          email: String(req.body?.email ?? ''),
          otp: String(req.body?.otp ?? ''),
          newPassword: String(req.body?.newPassword ?? ''),
          requestIp,
        });
        const sessionToken = setSessionCookie(
          res,
          req,
          result.profile.uid,
          result.tokenVersion,
        );
        res.json({ ok: true, profile: result.profile, sessionToken });
      } catch (error) {
        handleRouteError(res, error, 'Gagal mereset password akun.');
      }
    },
  );

  // ==========================================================================
  // Users
  // ==========================================================================
  router.get('/users/me', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const profile = await getUserByUid(req.user!.uid);
      res.json({ profile });
    } catch (error) {
      handleRouteError(res, error, 'Gagal memuat profil pengguna.');
    }
  });

  router.post('/users/me', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const profile = await createUserProfileDb({
        uid: req.user!.uid,
        name: String(req.body?.name ?? ''),
        email: String(req.user!.email ?? ''),
        photoURL: String(req.body?.photoURL ?? req.user!.picture ?? ''),
      });
      res.json({ profile });
    } catch (error) {
      handleRouteError(res, error, 'Gagal membuat profil pengguna.');
    }
  });

  router.patch('/users/me/name', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const profile = await updateUserProfileNameDb(
        req.user!.uid,
        String(req.body?.name ?? ''),
      );
      res.json({ profile });
    } catch (error) {
      handleRouteError(res, error, 'Gagal memperbarui nama profil.');
    }
  });

  router.patch('/users/me/username', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const profile = await updateUsernameDb(
        req.user!.uid,
        String(req.body?.username ?? ''),
      );
      res.json({ profile });
    } catch (error) {
      handleRouteError(res, error, 'Gagal memperbarui username.');
    }
  });

  router.patch('/users/me/email', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const profile = await updateAccountEmailDb(
        req.user!.uid,
        String(req.body?.email ?? ''),
      );
      res.json({ profile });
    } catch (error) {
      handleRouteError(res, error, 'Gagal memperbarui alamat email.');
    }
  });

  router.put('/users/me/password', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const result = await setAccountPasswordDb(req.user!.uid, req.body ?? {});
      const sessionToken = setSessionCookie(
        res,
        req,
        result.profile.uid,
        result.tokenVersion,
      );
      res.json({ profile: result.profile, sessionToken });
    } catch (error) {
      handleRouteError(res, error, 'Gagal menyimpan password akun.');
    }
  });

  router.post('/users/me/link-google', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const idToken =
        typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '';
      if (!idToken) {
        res.status(400).json({ error: 'Token Google wajib disertakan.' });
        return;
      }

      let decoded;
      try {
        decoded = await adminAuth.verifyIdToken(idToken);
      } catch {
        res.status(401).json({ error: 'Verifikasi akun Google gagal atau sesi telah kedaluwarsa.' });
        return;
      }

      const profile = await linkGoogleToAccountDb(req.user!.uid, {
        googleUid: decoded.uid,
        email: decoded.email ?? '',
        emailVerified: Boolean(decoded.email_verified),
        photoURL: typeof decoded.picture === 'string' ? decoded.picture : '',
      });
      res.json({ profile });
    } catch (error) {
      handleRouteError(res, error, 'Gagal mengaitkan akun Google.');
    }
  });

  router.patch(
    '/users/me/account-type',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const profile = await updateUserAccountTypeDb(
          req.user!.uid,
          req.body?.accountType,
        );
        res.json({ profile });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memperbarui tipe akun.');
      }
    },
  );

  router.patch(
    '/users/me/theme',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const profile = await updateUserThemePreferenceDb(
          req.user!.uid,
          req.body?.themePreference,
        );
        res.json({ profile });
      } catch (error) {
        handleRouteError(res, error, 'Gagal menyimpan preferensi tema tampilan.');
      }
    },
  );

  router.patch(
    '/users/me/contact',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const profile = await updateUserContactDb(req.user!.uid, {
          whatsapp: req.body?.whatsapp,
          telegram: req.body?.telegram,
        });
        res.json({ profile });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memperbarui informasi kontak.');
      }
    },
  );

  router.patch(
    '/users/me/visibility',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const profile = await updateUserVisibilityDb(req.user!.uid, {
          contactVisibility: req.body?.contactVisibility,
          paymentVisibility: req.body?.paymentVisibility,
          otherInfoVisibility: req.body?.otherInfoVisibility,
        });
        res.json({ profile });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memperbarui pengaturan visibilitas.');
      }
    },
  );

  router.get(
    '/users/by-username/:username/public-profile',
    async (req: AuthRequest, res: Response) => {
      try {
        const viewerUid = await resolveOptionalAuthUid(req);
        const profile = await getPublicUserProfileDb(viewerUid ?? null, {
          username: String(req.params.username || ''),
        });
        res.json({ profile });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memuat profil pengguna.');
      }
    },
  );

  router.get(
    '/users/:uid/public-profile',
    async (req: AuthRequest, res: Response) => {
      try {
        const viewerUid = await resolveOptionalAuthUid(req);
        const profile = await getPublicUserProfileDb(viewerUid ?? null, {
          uid: String(req.params.uid || ''),
        });
        res.json({ profile });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memuat profil pengguna.');
      }
    },
  );

  router.post(
    '/migration/import-legacy',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const result = await importLegacyFirestoreDataDb(
          req.user!.uid,
          String(req.user!.email ?? ''),
          String(req.user!.name ?? ''),
          (req.body ?? {}) as LegacyImportPayload,
        );
        broadcastTopics(
          `user:${req.user!.uid}`,
          `forms:mine:${req.user!.uid}`,
          `submissions:mine:${req.user!.uid}`,
          `take-items:mine:${req.user!.uid}`,
          `recaps:mine:${req.user!.uid}`,
        );
        res.json(result);
      } catch (error) {
        handleRouteError(res, error, 'Gagal memulihkan data akun lama.');
      }
    },
  );

  // ==========================================================================
  // Payment Info & Methods
  // ==========================================================================
  router.get(
    '/payment-info/:uid',
    async (req: AuthRequest, res: Response) => {
      try {
        const viewerUid = await resolveOptionalAuthUid(req);
        const info = await getPaymentInfoForViewerDb(
          viewerUid ?? null,
          String(req.params.uid || ''),
        );
        res.json({ info });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memuat informasi pembayaran.');
      }
    },
  );

  router.put('/payment-info/me', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const info = await saveMyPaymentInfoDb(req.user!.uid, req.body ?? {});
      res.json({ info });
    } catch (error) {
      handleRouteError(res, error, 'Gagal menyimpan informasi pembayaran.');
    }
  });

  router.delete(
    '/payment-info/me',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        await deleteMyPaymentInfoDb(req.user!.uid);
        res.json({ ok: true });
      } catch (error) {
        handleRouteError(res, error, 'Gagal menghapus informasi pembayaran.');
      }
    },
  );

  router.get(
    '/payment-methods/me',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const methods = await listMyPaymentMethodsDb(req.user!.uid);
        res.json({ methods });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memuat daftar metode pembayaran.');
      }
    },
  );

  router.post(
    '/payment-methods/me',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const id = await addMyPaymentMethodDb(
          req.user!.uid,
          req.body ?? {},
          Boolean(req.body?.setAsDisplayed),
        );
        res.json({ id });
      } catch (error) {
        handleRouteError(res, error, 'Gagal menambah metode pembayaran.');
      }
    },
  );

  router.put(
    '/payment-methods/me/:methodId',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        await updateMyPaymentMethodDb(
          req.user!.uid,
          String(req.params.methodId || ''),
          req.body ?? {},
          Boolean(req.body?.isCurrentlyDisplayed),
        );
        res.json({ ok: true });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memperbarui metode pembayaran.');
      }
    },
  );

  router.post(
    '/payment-methods/me/:methodId/select',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        await selectDisplayedPaymentMethodDb(
          req.user!.uid,
          String(req.params.methodId || ''),
        );
        res.json({ ok: true });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memilih metode pembayaran utama.');
      }
    },
  );

  router.delete(
    '/payment-methods/me/:methodId',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        await deleteMyPaymentMethodDb(
          req.user!.uid,
          String(req.params.methodId || ''),
          Boolean(req.body?.wasCurrentlyDisplayed),
          typeof req.body?.nextActiveMethodId === 'string'
            ? req.body.nextActiveMethodId
            : null,
        );
        res.json({ ok: true });
      } catch (error) {
        handleRouteError(res, error, 'Gagal menghapus metode pembayaran.');
      }
    },
  );

  // ==========================================================================
  // Social Accounts
  // ==========================================================================
  router.get(
    '/social-accounts/me',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const accounts = await listSocialAccountsDb(req.user!.uid);
        res.json({ accounts });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memuat akun media sosial.');
      }
    },
  );

  router.post(
    '/social-accounts/me',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const id = await addSocialAccountDb(req.user!.uid, req.body ?? {});
        res.json({ id });
      } catch (error) {
        handleRouteError(res, error, 'Gagal menambah akun media sosial.');
      }
    },
  );

  router.put(
    '/social-accounts/me/:accountId',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        await updateSocialAccountDb(
          req.user!.uid,
          String(req.params.accountId || ''),
          req.body ?? {},
        );
        res.json({ ok: true });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memperbarui akun media sosial.');
      }
    },
  );

  router.delete(
    '/social-accounts/me/:accountId',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        await deleteSocialAccountDb(
          req.user!.uid,
          String(req.params.accountId || ''),
        );
        res.json({ ok: true });
      } catch (error) {
        handleRouteError(res, error, 'Gagal menghapus akun media sosial.');
      }
    },
  );

  // ==========================================================================
  // Team Invites & Connections
  // ==========================================================================
  router.post('/team-invites', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const invite = await createTeamInviteDb({
        inviterId: req.user!.uid,
        inviterName: String(req.body?.inviterName ?? req.user!.name ?? 'Kreator'),
        inviterEmail: String(req.user!.email ?? ''),
        relationType: req.body?.relationType,
        teamLabel: req.body?.teamLabel,
        inviteMode: req.body?.inviteMode,
        targetEmail: req.body?.targetEmail,
        targetIdentifier: req.body?.targetIdentifier,
      });
      res.json({ invite });
    } catch (error) {
      handleRouteError(res, error, 'Gagal membuat undangan tim.');
    }
  });

  router.post(
    '/team-invites/link/activate',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const invite = await activateTeamInviteLinkDb({
          inviterId: req.user!.uid,
          inviterName: String(req.body?.inviterName ?? req.user!.name ?? 'Kreator'),
          inviterEmail: String(req.user!.email ?? ''),
          relationType: req.body?.relationType,
        });
        res.json({ invite });
      } catch (error) {
        handleRouteError(res, error, 'Gagal mengaktifkan tautan undangan.');
      }
    },
  );

  router.post(
    '/team-invites/link/disable',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const invite = await disableTeamInviteLinkDb(
          req.user!.uid,
          req.body?.relationType,
        );
        res.json({ invite });
      } catch (error) {
        handleRouteError(res, error, 'Gagal menonaktifkan tautan undangan.');
      }
    },
  );

  router.post(
    '/team-invites/link/regenerate',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const invite = await regenerateTeamInviteLinkDb({
          inviterId: req.user!.uid,
          inviterName: String(req.body?.inviterName ?? req.user!.name ?? 'Kreator'),
          inviterEmail: String(req.user!.email ?? ''),
          relationType: req.body?.relationType,
        });
        res.json({ invite });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memperbarui tautan undangan.');
      }
    },
  );

  router.get(
    '/team-invites/sent',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const invites = await listSentTeamInvitesDb(req.user!.uid);
        res.json({ invites });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memuat undangan terkirim.');
      }
    },
  );

  router.get(
    '/team-invites/incoming',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const invites = await listIncomingTeamInvitesDb(
          String(req.user!.email ?? ''),
          req.user!.uid,
        );
        res.json({ invites });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memuat undangan masuk.');
      }
    },
  );

  router.get(
    '/team-invites/:token',
    async (req: AuthRequest, res: Response) => {
      try {
        const viewer = await resolveOptionalAuthUser(req);
        const invite = await getTeamInviteByTokenDb(
          String(req.params.token || ''),
          viewer?.uid,
          viewer?.email,
        );
        res.json({ invite });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memuat detail undangan.');
      }
    },
  );

  router.post(
    '/team-invites/:inviteId/revoke',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        await revokeTeamInviteDb(String(req.params.inviteId || ''), req.user!.uid);
        res.json({ ok: true });
      } catch (error) {
        handleRouteError(res, error, 'Gagal membatalkan undangan.');
      }
    },
  );

  router.delete(
    '/team-invites/:inviteId',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        await deleteTeamInviteDb(String(req.params.inviteId || ''), req.user!.uid);
        res.json({ ok: true });
      } catch (error) {
        handleRouteError(res, error, 'Gagal menghapus undangan.');
      }
    },
  );

  router.post(
    '/team-invites/:inviteId/decline',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        await declineTeamInviteDb(
          String(req.params.inviteId || ''),
          String(req.user!.email ?? ''),
          req.user!.uid,
        );
        res.json({ ok: true });
      } catch (error) {
        handleRouteError(res, error, 'Gagal menolak undangan.');
      }
    },
  );

  router.post(
    '/team-invites/:inviteId/accept',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        await acceptTeamInviteDb(
          String(req.params.inviteId || ''),
          req.user!.uid,
          String(req.user!.email ?? ''),
          typeof req.body?.inviteToken === 'string' ? req.body.inviteToken : undefined,
        );
        res.json({ ok: true });
      } catch (error) {
        handleRouteError(res, error, 'Gagal menerima undangan.');
      }
    },
  );

  router.get(
    '/team-connections/owned',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const connections = await listMyTeamConnectionsDb(req.user!.uid);
        res.json({ connections });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memuat daftar koneksi tim.');
      }
    },
  );

  router.get(
    '/team-connections/joined',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const connections = await listJoinedTeamConnectionsDb(req.user!.uid);
        res.json({ connections });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memuat daftar tim yang diikuti.');
      }
    },
  );

  router.post(
    '/team-connections/sync-name',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        await syncJoinedTeamConnectionsNameDb(
          req.user!.uid,
          String(req.body?.displayName ?? ''),
          req.body?.accountType,
        );
        res.json({ ok: true });
      } catch (error) {
        handleRouteError(res, error, 'Gagal menyinkronkan nama tim.');
      }
    },
  );

  router.post(
    '/team-connections/:connectionId/promote',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const invite = await promoteConnectionToPartnerDb(
          String(req.params.connectionId || ''),
          req.user!.uid,
          String(req.user!.email ?? ''),
        );
        res.json({ invite });
      } catch (error) {
        handleRouteError(res, error, 'Gagal mengirim konfirmasi Partner/Tim.');
      }
    },
  );

  router.post(
    '/team-connections/:connectionId/downgrade',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        await downgradePartnerToMemberDb(
          String(req.params.connectionId || ''),
          req.user!.uid,
        );
        res.json({ ok: true });
      } catch (error) {
        handleRouteError(res, error, 'Gagal mengubah peran koneksi tim.');
      }
    },
  );

  router.delete(
    '/team-connections/:connectionId',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        await removeTeamConnectionDb(
          String(req.params.connectionId || ''),
          req.user!.uid,
        );
        res.json({ ok: true });
      } catch (error) {
        handleRouteError(res, error, 'Gagal menghapus koneksi tim.');
      }
    },
  );

  router.get(
    '/dashboard/performance-summary',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const includeArchived =
          req.query.includeArchived === '1' || req.query.includeArchived === 'true';
        const summary = await getDashboardPerformanceSummaryDb(req.user!.uid, {
          includeArchived,
        });
        res.json({ summary });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memuat ringkasan kinerja.');
      }
    },
  );

  // ==========================================================================
  // Forms, Batch Groups & Questions
  // ==========================================================================
  router.get('/forms/mine', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const rawLimit = Number(req.query.limit);
      const limitCount =
        Number.isFinite(rawLimit) && rawLimit > 0 ? rawLimit : undefined;
      const excludeArchived =
        req.query.excludeArchived === '1' || req.query.excludeArchived === 'true';
      const items = await listUserFormsDb(req.user!.uid, limitCount, {
        excludeArchived,
      });
      res.json({ forms: items });
    } catch (error) {
      handleRouteError(res, error, 'Gagal memuat daftar formulir.');
    }
  });

  router.get('/forms/shared-to-me', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const items = await listSharedFormsForUserDb(req.user!.uid);
      res.json({ forms: items });
    } catch (error) {
      handleRouteError(res, error, 'Gagal memuat daftar formulir yang dibagikan.');
    }
  });

  router.post('/forms/:formId/distribute', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const formId = String(req.params.formId || '');
      await distributeFormDb({
        formId,
        ownerId: req.user!.uid,
        ownerName: String(req.body?.ownerName ?? req.user!.name ?? 'Kreator'),
        recipients: Array.isArray(req.body?.recipients) ? req.body.recipients : [],
      });
      broadcastTopics(`form:${formId}:distributions`);
      res.json({ ok: true });
    } catch (error) {
      handleRouteError(res, error, 'Gagal membagikan formulir.');
    }
  });

  router.get('/forms/:formId/distributions', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const formId = String(req.params.formId || '');
      const distributions = await listFormDistributionsDb(formId, req.user!.uid);
      res.json({ distributions });
    } catch (error) {
      handleRouteError(res, error, 'Gagal memuat daftar distribusi formulir.');
    }
  });

  router.delete('/form-distributions/:distributionId', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const distId = String(req.params.distributionId || '');
      await deleteFormDistributionDb(distId, req.user!.uid);
      res.json({ ok: true });
    } catch (error) {
      handleRouteError(res, error, 'Gagal membatalkan distribusi formulir.');
    }
  });

  router.post('/forms', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const rawLimit = req.body?.initialResponseLimit;
      const limit =
        typeof rawLimit === 'number' && Number.isFinite(rawLimit) ? rawLimit : null;
      const id = await createDraftFormDb(
        req.user!.uid,
        String(req.body?.ownerName ?? req.user!.name ?? 'Pengguna'),
        limit,
        req.user!.email ?? '',
      );
      broadcastTopics(
        `forms:mine:${req.user!.uid}`,
        `dashboard:performance:${req.user!.uid}`,
      );
      res.json({ id });
    } catch (error) {
      handleRouteError(res, error, 'Gagal membuat draf formulir.');
    }
  });

  router.get('/forms/:formId', async (req: AuthRequest, res: Response) => {
    try {
      const viewer = await resolveOptionalAuthUser(req);
      const form = await getFormByIdDb(
        String(req.params.formId || ''),
        viewer?.uid,
      );
      if (!viewer && form && form.status === 'Draft') {
        res.json({ form: null });
        return;
      }
      res.json({ form });
    } catch (error) {
      handleRouteError(res, error, 'Gagal memuat detail formulir.');
    }
  });

  router.put(
    '/forms/:formId/custom-conditions',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const formId = String(req.params.formId || '');
        const result = await updateFormCustomConditionsDb({
          formId,
          ownerId: req.user!.uid,
          conditions: req.body?.conditions,
        });
        const topicSet = new Set<string>([`forms:mine:${result.ownerId}`]);
        for (const fId of result.affectedFormIds) {
          topicSet.add(`form:${fId}`);
          topicSet.add(`submissions:form:${fId}`);
          topicSet.add(`shared-form-submissions:${fId}`);
        }
        broadcastTopics(...topicSet);
        res.json({
          conditions: result.conditions,
          affectedFormIds: result.affectedFormIds,
        });
      } catch (error) {
        handleRouteError(res, error, 'Gagal menyimpan daftar kondisi kustom.');
      }
    },
  );

  router.patch(
    '/forms/:formId/metadata',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const formId = String(req.params.formId || '');
        await updateFormMetadataDb(formId, req.user!.uid, req.body ?? {});
        broadcastTopics(
          `form:${formId}`,
          `forms:mine:${req.user!.uid}`,
          `dashboard:performance:${req.user!.uid}`,
        );
        res.json({ ok: true });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memperbarui detail formulir.');
      }
    },
  );

  router.patch(
    '/forms/:formId/response-limit',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const formId = String(req.params.formId || '');
        const body = (req.body ?? {}) as Record<string, unknown>;
        const hasTotal = Object.prototype.hasOwnProperty.call(body, 'responseLimit');
        const hasPerUser = Object.prototype.hasOwnProperty.call(
          body,
          'perUserResponseLimit',
        );

        let responseLimit: number | null | undefined = undefined;
        if (hasTotal) {
          const raw = body.responseLimit;
          if (raw === null) {
            responseLimit = null;
          } else {
            const parsed = Number(raw);
            responseLimit = Number.isFinite(parsed) ? parsed : null;
          }
        }

        let perUserResponseLimit: number | null | undefined = undefined;
        if (hasPerUser) {
          const rawPerUser = body.perUserResponseLimit;
          if (rawPerUser === null) {
            perUserResponseLimit = null;
          } else {
            const parsed = Number(rawPerUser);
            if (!Number.isFinite(parsed) || parsed < 1) {
              res
                .status(400)
                .json({ error: 'Batas pengisian per responden tidak valid.' });
              return;
            }
            perUserResponseLimit = parsed;
          }
        }

        await updateFormResponseLimitDb(
          formId,
          req.user!.uid,
          responseLimit,
          perUserResponseLimit,
          req.user!.email ?? '',
        );
        broadcastTopics(`form:${formId}`, `forms:mine:${req.user!.uid}`);
        res.json({ ok: true });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memperbarui batas respons.');
      }
    },
  );

  router.patch(
    '/forms/:formId/schedule',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const formId = String(req.params.formId || '');
        await updateFormScheduleDb(formId, req.user!.uid, {
          submissionOpenAt: req.body?.submissionOpenAt ?? null,
          submissionCloseAt: req.body?.submissionCloseAt ?? null,
        });
        broadcastTopics(`form:${formId}`, `forms:mine:${req.user!.uid}`);
        res.json({ ok: true });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memperbarui jadwal pengisian formulir.');
      }
    },
  );

  router.patch(
    '/forms/:formId/approvement',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const formId = String(req.params.formId || '');
        await updateFormApprovementDb(formId, req.user!.uid, {
          approvementEnabled: req.body?.approvementEnabled,
          approvementRoles: req.body?.approvementRoles,
        });
        broadcastTopics(
          `form:${formId}`,
          `forms:mine:${req.user!.uid}`,
          `dashboard:performance:${req.user!.uid}`,
        );
        res.json({ ok: true });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memperbarui pengaturan Approvement formulir.');
      }
    },
  );

  router.patch(
    '/forms/:formId/submission-target-config',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const formId = String(req.params.formId || '');
        await updateFormSubmissionTargetConfigDb(formId, req.user!.uid, {
          submissionTargetEnabled: req.body?.submissionTargetEnabled,
          submissionTargetDescription: req.body?.submissionTargetDescription,
          submissionTargetDeadlineEnabled: req.body?.submissionTargetDeadlineEnabled,
          submissionTargetDeadlineMode: req.body?.submissionTargetDeadlineMode,
          submissionTargetFixedDeadlineAt: req.body?.submissionTargetFixedDeadlineAt,
        });
        broadcastTopics(
          `form:${formId}`,
          `forms:mine:${req.user!.uid}`,
          `submission-targets:form:${formId}`,
          `shared-submission-targets:${formId}`,
        );
        res.json({ ok: true });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memperbarui pengaturan Submission Target.');
      }
    },
  );

  router.patch(
    '/forms/:formId/take-item-config',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const formId = String(req.params.formId || '');
        await updateFormTakeItemConfigDb(formId, req.user!.uid, {
          takeItemListId:
            typeof req.body?.takeItemListId === 'string'
              ? req.body.takeItemListId
              : null,
          takeItemListTitle:
            typeof req.body?.takeItemListTitle === 'string'
              ? req.body.takeItemListTitle
              : null,
        });
        broadcastTopics(
          `form:${formId}`,
          `forms:mine:${req.user!.uid}`,
          `submission-targets:form:${formId}`,
          `shared-submission-targets:${formId}`,
        );
        res.json({ ok: true });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memperbarui daftar item formulir.');
      }
    },
  );

  router.get(
    '/forms/:formId/fee',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const fee = await getFormPrivateFeeDb(
          String(req.params.formId || ''),
          req.user!.uid,
        );
        res.json({ fee });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memuat konfigurasi fee formulir.');
      }
    },
  );

  router.put(
    '/forms/:formId/fee',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        await updateFormPrivateFeeDb(
          String(req.params.formId || ''),
          req.user!.uid,
          Number(req.body?.fee) || 0,
        );
        res.json({ ok: true });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memperbarui fee formulir.');
      }
    },
  );

  router.post(
    '/forms/:formId/publish',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const formId = String(req.params.formId || '');
        const batchGroupId = await publishFormDb(
          formId,
          req.user!.uid,
          req.user!.email ?? '',
        );
        const targetUserIds = await listSubmissionTargetUserIdsForFormsDb([formId]);
        const topics = [
          `form:${formId}`,
          `forms:mine:${req.user!.uid}`,
          `submission-targets:form:${formId}`,
          `shared-submission-targets:${formId}`,
          ...targetUserIds.flatMap((uid) => [
            `submission-targets:mine:${uid}`,
            `my-submission-target:${formId}:${uid}`,
            `dashboard:performance:${uid}`,
          ]),
        ];
        if (batchGroupId) {
          topics.push(`batch-group:${batchGroupId}`);
        }
        broadcastTopics(...topics, `dashboard:performance:${req.user!.uid}`);
        res.json({ ok: true });
      } catch (error) {
        handleRouteError(res, error, 'Gagal menerbitkan formulir.');
      }
    },
  );

  router.post(
    '/forms/:formId/close',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const formId = String(req.params.formId || '');
        const batchGroupId = await closeFormDb(formId, req.user!.uid);
        const targetUserIds = await listSubmissionTargetUserIdsForFormsDb([formId]);
        const topics = [
          `form:${formId}`,
          `forms:mine:${req.user!.uid}`,
          `dashboard:performance:${req.user!.uid}`,
          `submission-targets:form:${formId}`,
          `shared-submission-targets:${formId}`,
          ...targetUserIds.flatMap((uid) => [
            `submission-targets:mine:${uid}`,
            `my-submission-target:${formId}:${uid}`,
            `dashboard:performance:${uid}`,
          ]),
        ];
        if (batchGroupId) {
          topics.push(`batch-group:${batchGroupId}`);
        }
        broadcastTopics(...topics);
        res.json({ ok: true });
      } catch (error) {
        handleRouteError(res, error, 'Gagal menutup formulir.');
      }
    },
  );

  router.post(
    '/forms/:formId/archive',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const formId = String(req.params.formId || '');
        const archived = req.body?.archived !== false;
        const batchGroupId = await setFormArchivedDb(formId, req.user!.uid, archived);
        const targetUserIds = await listSubmissionTargetUserIdsForFormsDb([formId]);
        const topics = [
          `form:${formId}`,
          `forms:mine:${req.user!.uid}`,
          `dashboard:performance:${req.user!.uid}`,
          `submission-targets:form:${formId}`,
          `shared-submission-targets:${formId}`,
          ...targetUserIds.flatMap((uid) => [
            `submission-targets:mine:${uid}`,
            `my-submission-target:${formId}:${uid}`,
            `dashboard:performance:${uid}`,
          ]),
        ];
        if (batchGroupId) {
          topics.push(`batch-group:${batchGroupId}`);
        }
        broadcastTopics(...topics);
        res.json({ ok: true });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memperbarui status arsip formulir.');
      }
    },
  );

  router.delete(
    '/forms/:formId',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const formId = String(req.params.formId || '');
        const targetUserIds = await listSubmissionTargetUserIdsForFormsDb([formId]);
        await deleteFormWithQuestionsDb(formId, req.user!.uid);
        broadcastTopics(
          `form:${formId}`,
          `batch-group:${formId}`,
          `forms:mine:${req.user!.uid}`,
          `dashboard:performance:${req.user!.uid}`,
          `submission-targets:form:${formId}`,
          `shared-submission-targets:${formId}`,
          ...targetUserIds.flatMap((uid) => [
            `submission-targets:mine:${uid}`,
            `my-submission-target:${formId}:${uid}`,
            `dashboard:performance:${uid}`,
          ]),
        );
        void deleteCloudinaryAssetsForForm(formId);
        void deleteSensitiveFilesForForm(formId);
        res.json({ ok: true });
      } catch (error) {
        handleRouteError(res, error, 'Gagal menghapus formulir.');
      }
    },
  );

  // ==========================================================================
  // Sensitif File Vault (Owner-Only)
  // ==========================================================================
  router.put(
    '/forms/:formId/sensitive-vault/password',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const formId = String(req.params.formId || '');
        const ipAddress =
          req.ip || req.headers['x-forwarded-for']?.toString().split(',')[0]?.trim() || '';
        const userAgent = req.headers['user-agent']?.toString() || '';
        const result = await setFormSensitiveVaultPasswordDb(
          formId,
          req.user!.uid,
          String(req.body?.newPassword ?? ''),
          typeof req.body?.currentPassword === 'string'
            ? req.body.currentPassword
            : undefined,
          {
            email: req.user!.email ?? '',
            ipAddress,
            userAgent,
          },
        );
        const topics = [`form:${formId}`, `forms:mine:${req.user!.uid}`];
        if (result.batchGroupId) {
          topics.push(`batch-group:${result.batchGroupId}`);
        }
        broadcastTopics(...topics);
        res.json({
          hasSensitiveVaultPassword: result.hasSensitiveVaultPassword,
          sensitiveVaultUpdatedAt: result.sensitiveVaultUpdatedAt,
        });
      } catch (error) {
        handleRouteError(res, error, 'Gagal menyimpan password brankas.');
      }
    },
  );

  router.post(
    '/forms/:formId/sensitive-vault/reset/request-otp',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const formId = String(req.params.formId || '');
        const requestIp =
          req.ip ||
          req.headers['x-forwarded-for']?.toString().split(',')[0]?.trim() ||
          '';
        const result = await requestVaultPasswordResetOtpDb({
          formId,
          ownerId: req.user!.uid,
          callerEmail: req.user!.email ?? '',
          requestIp,
        });
        res.json(result);
      } catch (error) {
        handleRouteError(res, error, 'Gagal mengirim kode OTP reset brankas.');
      }
    },
  );

  router.post(
    '/forms/:formId/sensitive-vault/reset',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const formId = String(req.params.formId || '');
        const ipAddress =
          req.ip || req.headers['x-forwarded-for']?.toString().split(',')[0]?.trim() || '';
        const userAgent = req.headers['user-agent']?.toString() || '';
        const result = await confirmVaultPasswordResetOtpDb({
          formId,
          ownerId: req.user!.uid,
          otp: String(req.body?.otp ?? ''),
          newPassword: String(req.body?.newPassword ?? ''),
          callerEmail: req.user!.email ?? '',
          ipAddress,
          userAgent,
        });
        clearUnlockRateLimit(req.user!.uid, formId);
        const topics = [`form:${formId}`, `forms:mine:${req.user!.uid}`];
        if (result.batchGroupId) {
          topics.push(`batch-group:${result.batchGroupId}`);
        }
        broadcastTopics(...topics);
        res.json({
          hasSensitiveVaultPassword: result.hasSensitiveVaultPassword,
          sensitiveVaultUpdatedAt: result.sensitiveVaultUpdatedAt,
        });
      } catch (error) {
        handleRouteError(res, error, 'Gagal mereset password brankas.');
      }
    },
  );

  router.post(
    '/forms/:formId/sensitive-vault/unlock',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const formId = String(req.params.formId || '');
        const ownerId = req.user!.uid;
        const rate = checkUnlockRateLimit(ownerId, formId);
        if (!rate.allowed) {
          const minutes = Math.ceil(rate.retryAfterSeconds / 60);
          res.status(429).json({
            error: `Terlalu banyak percobaan salah. Coba lagi dalam ${minutes} menit.`,
            retryAfterSeconds: rate.retryAfterSeconds,
          });
          return;
        }

        const check = await verifyFormSensitiveVaultPasswordDb(
          formId,
          ownerId,
          String(req.body?.password ?? ''),
        );
        const ipAddress =
          req.ip || req.headers['x-forwarded-for']?.toString().split(',')[0]?.trim() || '';
        const userAgent = req.headers['user-agent']?.toString() || '';

        if (!check.valid) {
          const failure = recordUnlockFailure(ownerId, formId);
          void recordSensitiveFileAccessLogDb({
            formId,
            actorUid: ownerId,
            actorEmail: req.user!.email ?? '',
            action: 'unlock_failed',
            ipAddress,
            userAgent,
          });
          res.status(failure.lockedUntil ? 429 : 403).json({
            error: failure.lockedUntil
              ? 'Terlalu banyak percobaan salah. Brankas dikunci sementara selama 15 menit.'
              : `Password brankas salah. Sisa percobaan: ${failure.remainingAttempts}.`,
            remainingAttempts: failure.remainingAttempts,
          });
          return;
        }

        clearUnlockRateLimit(ownerId, formId);
        const { token, expiresAt } = createVaultUnlockToken({
          formId,
          ownerId,
          vaultVersion: check.vaultVersion,
        });
        res.json({
          unlockToken: token,
          expiresAt,
          expiresInSeconds: 900,
        });
      } catch (error) {
        handleRouteError(res, error, 'Gagal membuka brankas sensitif.');
      }
    },
  );

  router.get(
    '/forms/:formId/sensitive-vault/logs',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const formId = String(req.params.formId || '');
        const logs = await listSensitiveFileAccessLogsDb(formId, req.user!.uid, 50);
        res.json({ logs });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memuat log akses brankas.');
      }
    },
  );

  router.post(
    '/forms/:formId/sensitive-files/access',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const formId = String(req.params.formId || '');
        const ownerId = req.user!.uid;
        const unlockToken = String(req.headers['x-vault-unlock-token'] ?? '').trim();
        const meta = await getFormSensitiveVaultMetaDb(formId, ownerId);
        if (!meta.hasPassword) {
          res.status(400).json({ error: 'Password brankas belum diatur.' });
          return;
        }

        const verified = verifyVaultUnlockToken(unlockToken, {
          formId,
          ownerId,
          vaultVersion: meta.vaultVersion,
        });
        if (!verified.valid) {
          res.status(401).json({
            error: verified.reason || 'Sesi brankas telah berakhir. Masukkan password kembali.',
            code: 'VAULT_LOCKED',
          });
          return;
        }

        const submissionId = String(req.body?.submissionId ?? '');
        const questionId = String(req.body?.questionId ?? '');
        const rawFileIndex = req.body?.fileIndex;
        const fileIndex =
          typeof rawFileIndex === 'number' &&
          Number.isInteger(rawFileIndex) &&
          rawFileIndex >= 0
            ? rawFileIndex
            : undefined;
        const mode = req.body?.mode === 'download' ? 'download' : 'view';

        const fileMeta = await getSubmissionSensitiveFileForOwnerDb(
          formId,
          submissionId,
          questionId,
          ownerId,
          fileIndex,
        );
        const plaintext = await readAndDecryptSensitiveFile(fileMeta.storagePath);

        const ipAddress =
          req.ip || req.headers['x-forwarded-for']?.toString().split(',')[0]?.trim() || '';
        const userAgent = req.headers['user-agent']?.toString() || '';

        void recordSensitiveFileAccessLogDb({
          formId,
          submissionId,
          questionId,
          fileName: fileMeta.fileName,
          actorUid: ownerId,
          actorEmail: req.user!.email ?? '',
          action: mode,
          ipAddress,
          userAgent,
        });

        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('X-File-Name', encodeURIComponent(fileMeta.fileName));
        res.setHeader('Content-Type', fileMeta.contentType || 'application/octet-stream');
        res.setHeader(
          'Content-Disposition',
          `${mode === 'download' ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(fileMeta.fileName)}`,
        );
        res.send(plaintext);
      } catch (error) {
        handleRouteError(res, error, 'Gagal membuka sensitif content.');
      }
    },
  );

  router.post(
    '/forms/:formId/batches',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const sourceFormId = String(req.params.formId || '');
        const result = await createFormBatchDb(
          sourceFormId,
          req.user!.uid,
          String(req.body?.ownerName ?? req.user!.name ?? 'Pengguna'),
          req.user!.email ?? '',
        );
        broadcastTopics(
          `batch-group:${result.groupId}`,
          `form:${sourceFormId}`,
          `forms:mine:${req.user!.uid}`,
          `dashboard:performance:${req.user!.uid}`,
        );
        res.json({ id: result.id });
      } catch (error) {
        handleRouteError(res, error, 'Gagal membuat sheet baru.');
      }
    },
  );

  // ==========================================================================
  // Form Templates
  // ==========================================================================
  router.get(
    '/form-templates/mine',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const templates = await listUserFormTemplatesDb(req.user!.uid);
        res.json({ templates });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memuat daftar template formulir.');
      }
    },
  );

  router.post(
    '/form-templates',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const template = await createFormTemplateDb(
          req.user!.uid,
          String(req.body?.ownerName ?? req.user!.name ?? 'Pengguna'),
          {
            name: req.body?.name,
            description: req.body?.description,
            questions: req.body?.questions,
            settings: req.body?.settings,
          },
        );
        broadcastTopics(`form-templates:mine:${req.user!.uid}`);
        res.json({ template });
      } catch (error) {
        handleRouteError(res, error, 'Gagal membuat template formulir.');
      }
    },
  );

  router.get(
    '/form-templates/:templateId',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const template = await getFormTemplateByIdDb(
          String(req.params.templateId || ''),
          req.user!.uid,
        );
        res.json({ template });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memuat template formulir.');
      }
    },
  );

  router.post(
    '/forms/:formId/template',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const formId = String(req.params.formId || '');
        const template = await createFormTemplateFromFormDb(
          formId,
          req.user!.uid,
          String(req.body?.ownerName ?? req.user!.name ?? 'Pengguna'),
          {
            name: req.body?.name,
            description: req.body?.description,
          },
        );
        broadcastTopics(`form-templates:mine:${req.user!.uid}`);
        res.json({ template });
      } catch (error) {
        handleRouteError(res, error, 'Gagal menyimpan formulir sebagai template.');
      }
    },
  );

  router.patch(
    '/form-templates/:templateId',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const templateId = String(req.params.templateId || '');
        const template = await updateFormTemplateDb(templateId, req.user!.uid, {
          name: req.body?.name,
          description: req.body?.description,
          questions: req.body?.questions,
          settings: req.body?.settings,
        });
        broadcastTopics(`form-templates:mine:${req.user!.uid}`);
        res.json({ template });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memperbarui template formulir.');
      }
    },
  );

  router.delete(
    '/form-templates/:templateId',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const templateId = String(req.params.templateId || '');
        await deleteFormTemplateDb(templateId, req.user!.uid);
        broadcastTopics(`form-templates:mine:${req.user!.uid}`);
        res.json({ ok: true });
      } catch (error) {
        handleRouteError(res, error, 'Gagal menghapus template formulir.');
      }
    },
  );

  router.post(
    '/form-templates/presets/:presetKey/use',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const presetKey = String(req.params.presetKey || '');
        const result = await createFormFromSystemPresetDb({
          presetKey,
          ownerId: req.user!.uid,
          ownerEmail: req.user!.email ?? '',
          ownerName: String(req.body?.ownerName ?? req.user!.name ?? 'Pengguna'),
        });
        broadcastTopics(
          `forms:mine:${req.user!.uid}`,
          `dashboard:performance:${req.user!.uid}`,
        );
        res.json({ id: result.id });
      } catch (error) {
        handleRouteError(
          res,
          error,
          'Gagal membuat formulir dari template bawaan.',
        );
      }
    },
  );

  router.post(
    '/form-templates/:templateId/use',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const templateId = String(req.params.templateId || '');
        const rawLimit = req.body?.initialResponseLimit;
        const limit =
          typeof rawLimit === 'number' && Number.isFinite(rawLimit)
            ? rawLimit
            : null;
        const result = await createFormFromTemplateDb(
          templateId,
          req.user!.uid,
          String(req.body?.ownerName ?? req.user!.name ?? 'Pengguna'),
          limit,
          req.user!.email ?? '',
        );
        broadcastTopics(
          `forms:mine:${req.user!.uid}`,
          `form-templates:mine:${req.user!.uid}`,
          `dashboard:performance:${req.user!.uid}`,
        );
        res.json({ id: result.id });
      } catch (error) {
        handleRouteError(res, error, 'Gagal membuat formulir dari template.');
      }
    },
  );

  router.get(
    '/batch-groups/:groupId',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const group = await getBatchGroupDb(String(req.params.groupId || ''));
        res.json({ group });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memuat grup sheet.');
      }
    },
  );

  router.patch(
    '/batch-groups/:groupId',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const groupId = String(req.params.groupId || '');
        const title = String(req.body?.title || '');
        const updated = await updateBatchGroupTitleDb(groupId, req.user!.uid, title);
        broadcastTopics(`batch-group:${groupId}`, `forms:mine:${req.user!.uid}`);
        res.json({ group: updated });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memperbarui judul grup sheet.');
      }
    },
  );

  router.post(
    '/batch-groups/:groupId/archive',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const groupId = String(req.params.groupId || '');
        const archived = req.body?.archived !== false;
        const formIds = await setBatchGroupArchivedDb(groupId, req.user!.uid, archived);
        const targetUserIds = await listSubmissionTargetUserIdsForFormsDb(formIds);
        broadcastTopics(
          `batch-group:${groupId}`,
          `forms:mine:${req.user!.uid}`,
          `dashboard:performance:${req.user!.uid}`,
          ...formIds.map((id) => `form:${id}`),
          ...formIds.flatMap((id) => [
            `submission-targets:form:${id}`,
            `shared-submission-targets:${id}`,
          ]),
          ...targetUserIds.flatMap((uid) => [
            `submission-targets:mine:${uid}`,
            `dashboard:performance:${uid}`,
          ]),
        );
        res.json({ ok: true });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memperbarui status arsip grup sheet.');
      }
    },
  );

  router.get(
    '/forms/:formId/questions',
    async (req: AuthRequest, res: Response) => {
      try {
        const formId = String(req.params.formId || '');
        const viewer = await resolveOptionalAuthUser(req);
        if (!viewer) {
          const form = await getFormByIdDb(formId);
          if (!form || form.status !== 'Published') {
            res.json({ questions: [] });
            return;
          }
        }
        const questions = await listFormQuestionsDb(formId);
        res.json({ questions });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memuat daftar pertanyaan.');
      }
    },
  );

  router.post(
    '/forms/:formId/questions',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const formId = String(req.params.formId || '');
        const id = await addFormQuestionDb(
          formId,
          req.user!.uid,
          req.body?.type,
          Number(req.body?.order) || 0,
          Number(req.body?.uploadMaxSizeMB) || 5,
          req.user!.email ?? '',
        );
        broadcastTopics(`form:${formId}:questions`);
        res.json({ id });
      } catch (error) {
        handleRouteError(res, error, 'Gagal menambahkan pertanyaan.');
      }
    },
  );

  router.put(
    '/forms/:formId/questions/reorder',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const formId = String(req.params.formId || '');
        const ids = Array.isArray(req.body?.orderedQuestionIds)
          ? req.body.orderedQuestionIds
          : [];
        await reorderFormQuestionsDb(formId, req.user!.uid, ids);
        broadcastTopics(`form:${formId}:questions`);
        res.json({ ok: true });
      } catch (error) {
        handleRouteError(res, error, 'Gagal mengubah urutan pertanyaan.');
      }
    },
  );

  router.put(
    '/forms/:formId/questions/:questionId',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const formId = String(req.params.formId || '');
        await saveFormQuestionDb(
          formId,
          req.user!.uid,
          String(req.params.questionId || ''),
          req.body ?? {},
          req.user!.email ?? '',
        );
        broadcastTopics(`form:${formId}:questions`);
        res.json({ ok: true });
      } catch (error) {
        handleRouteError(res, error, 'Gagal menyimpan pertanyaan.');
      }
    },
  );

  router.post(
    '/forms/:formId/questions/duplicate',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const formId = String(req.params.formId || '');
        const id = await duplicateFormQuestionDb(
          formId,
          req.user!.uid,
          req.body?.source ?? {},
          Number(req.body?.newOrder) || 0,
          req.user!.email ?? '',
        );
        broadcastTopics(`form:${formId}:questions`);
        res.json({ id });
      } catch (error) {
        handleRouteError(res, error, 'Gagal menduplikasi pertanyaan.');
      }
    },
  );

  router.delete(
    '/forms/:formId/questions/:questionId',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const formId = String(req.params.formId || '');
        await deleteFormQuestionDb(
          formId,
          req.user!.uid,
          String(req.params.questionId || ''),
        );
        broadcastTopics(`form:${formId}:questions`);
        res.json({ ok: true });
      } catch (error) {
        handleRouteError(res, error, 'Gagal menghapus pertanyaan.');
      }
    },
  );

  // ==========================================================================
  // Submissions
  // ==========================================================================
  router.get(
    '/submissions/mine',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const rawLimit = Number(req.query.limit);
        const limitCount =
          Number.isFinite(rawLimit) && rawLimit > 0 ? rawLimit : undefined;
        const items = await listUserSubmissionsDb(req.user!.uid, limitCount);
        res.json({ submissions: items });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memuat daftar pengisian.');
      }
    },
  );

  router.get(
    '/submissions/form/:formId',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const items = await listFormSubmissionsDb(
          String(req.params.formId || ''),
          req.user!.uid,
        );
        res.json({ submissions: items });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memuat respons formulir.');
      }
    },
  );

  router.get(
    '/submissions/:submissionId',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const submission = await getSubmissionByIdDb(
          String(req.params.submissionId || ''),
          req.user!.uid,
        );
        res.json({ submission });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memuat detail respons.');
      }
    },
  );

  router.post('/submissions', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const result = await submitFormResponseDb({
        submissionId: req.body?.submissionId,
        formId: String(req.body?.formId ?? ''),
        userId: req.user!.uid,
        userName: String(req.body?.userName ?? req.user!.name ?? 'Pengguna'),
        answers: req.body?.answers,
        questionSnapshots: req.body?.questionSnapshots,
        stageId: req.body?.stageId,
      });
      broadcastTopics(
        `submissions:form:${result.formId}`,
        `shared-form-submissions:${result.formId}`,
        `form:${result.formId}`,
        `forms:mine:${result.formOwnerId}`,
        `submissions:mine:${req.user!.uid}`,
        `dashboard:performance:${result.formOwnerId}`,
        `dashboard:performance:${req.user!.uid}`,
        ...(result.submissionTargetId
          ? [
              `submission-targets:form:${result.formId}`,
              `shared-submission-targets:${result.formId}`,
              `submission-targets:mine:${req.user!.uid}`,
              `my-submission-target:${result.formId}:${req.user!.uid}`,
            ]
          : []),
      );
      void checkStorageAndNotifyIfNeeded();
      res.json({ submissionId: result.submissionId });
    } catch (error) {
      handleRouteError(res, error, 'Gagal mengirim jawaban formulir.');
    }
  });

  router.post(
    '/forms/:formId/import-submissions',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const formId = String(req.params.formId || '');
        const result = await importFormSubmissionsDb({
          formId,
          ownerUid: req.user!.uid,
          submissions: req.body?.submissions,
        });
        broadcastTopics(
          `submissions:form:${formId}`,
          `shared-form-submissions:${formId}`,
          `form:${formId}`,
          `forms:mine:${req.user!.uid}`,
          `dashboard:performance:${req.user!.uid}`,
        );
        res.json(result);
      } catch (error) {
        handleRouteError(res, error, 'Gagal mengimpor data respons.');
      }
    },
  );


  router.get(
    '/forms/:formId/my-revision',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const submission = await getUserRevisionSubmissionForFormDb(
          String(req.params.formId || ''),
          req.user!.uid,
        );
        res.json({ submission });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memeriksa status revisi.');
      }
    },
  );

  router.get(
    '/forms/:formId/my-stage-progress',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const progress = await getUserStageProgressForFormDb(
          String(req.params.formId || ''),
          req.user!.uid,
        );
        res.json(progress);
      } catch (error) {
        handleRouteError(res, error, 'Gagal memeriksa progres pengisian halaman.');
      }
    },
  );

  router.get(
    '/forms/:formId/my-submission-count',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const count = await getUserFormSubmissionCountDb(
          String(req.params.formId || ''),
          req.user!.uid,
        );
        res.json({ count });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memeriksa jumlah pengisian Anda.');
      }
    },
  );

  router.patch(
    '/submissions/:submissionId/revise',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const result = await resubmitRevisionDb({
          submissionId: String(req.params.submissionId || ''),
          userId: req.user!.uid,
          userName: String(req.body?.userName ?? req.user!.name ?? 'Pengguna'),
          answers: req.body?.answers,
          questionSnapshots: req.body?.questionSnapshots,
          stageId: req.body?.stageId,
        });
        broadcastTopics(
          `submissions:form:${result.formId}`,
          `shared-form-submissions:${result.formId}`,
          `form:${result.formId}`,
          `forms:mine:${result.formOwnerId}`,
          `submissions:mine:${req.user!.uid}`,
          `dashboard:performance:${result.formOwnerId}`,
          `dashboard:performance:${req.user!.uid}`,
        );
        void checkStorageAndNotifyIfNeeded();
        res.json({ submissionId: result.submissionId });
      } catch (error) {
        handleRouteError(res, error, 'Gagal mengirim ulang revisi jawaban.');
      }
    },
  );

  router.patch(
    '/submissions/bulk-approval',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const result = await bulkUpdateSubmissionApprovalDb({
          submissionIds: req.body?.submissionIds,
          decision: req.body?.decision,
          note: req.body?.note,
          stageId: req.body?.stageId,
          actorRole: 'owner',
          actorUid: req.user!.uid,
          actorName: req.user!.name,
        });
        const topicSet = new Set<string>();
        for (const item of result.updated) {
          topicSet.add(`submissions:form:${item.formId}`);
          topicSet.add(`shared-form-submissions:${item.formId}`);
          topicSet.add(`form:${item.formId}`);
          topicSet.add(`forms:mine:${item.formOwnerId}`);
          topicSet.add(`submissions:mine:${item.respondentUid}`);
          topicSet.add(`dashboard:performance:${item.formOwnerId}`);
          topicSet.add(`dashboard:performance:${item.respondentUid}`);
          if (item.submissionTargetId) {
            topicSet.add(`submission-targets:form:${item.formId}`);
            topicSet.add(`shared-submission-targets:${item.formId}`);
            topicSet.add(`submission-targets:mine:${item.respondentUid}`);
            topicSet.add(`my-submission-target:${item.formId}:${item.respondentUid}`);
          }
          for (const listId of item.releasedListIds ?? []) {
            topicSet.add(`take-item:${listId}:items`);
          }
        }
        if (topicSet.size > 0) {
          broadcastTopics(...topicSet);
        }
        res.json({
          updated: result.updated.map((item) => item.submission),
          failed: result.failed,
        });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memperbarui status Approvement massal.');
      }
    },
  );

  router.patch(
    '/submissions/:submissionId/approval',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const result = await updateSubmissionApprovalDb({
          submissionId: String(req.params.submissionId || ''),
          decision: req.body?.decision,
          note: req.body?.note,
          stageId: req.body?.stageId,
          actorRole: 'owner',
          actorUid: req.user!.uid,
          actorName: req.user!.name,
        });
        broadcastTopics(
          `submissions:form:${result.formId}`,
          `shared-form-submissions:${result.formId}`,
          `form:${result.formId}`,
          `forms:mine:${result.formOwnerId}`,
          `submissions:mine:${result.respondentUid}`,
          `dashboard:performance:${result.formOwnerId}`,
          `dashboard:performance:${result.respondentUid}`,
          ...(result.submissionTargetId
            ? [
                `submission-targets:form:${result.formId}`,
                `shared-submission-targets:${result.formId}`,
                `submission-targets:mine:${result.respondentUid}`,
                `my-submission-target:${result.formId}:${result.respondentUid}`,
              ]
            : []),
          ...(result.releasedListIds ?? []).map((listId) => `take-item:${listId}:items`),
        );
        res.json({ submission: result.submission });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memperbarui status Approvement.');
      }
    },
  );

  router.patch(
    '/submissions/custom-condition',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const result = await applySubmissionCustomConditionDb({
          submissionIds: req.body?.submissionIds,
          ownerId: req.user!.uid,
          actorName: req.user!.name,
          conditionId: req.body?.conditionId,
          note: req.body?.note,
        });
        const topicSet = new Set<string>();
        for (const fId of result.affectedFormIds) {
          topicSet.add(`submissions:form:${fId}`);
          topicSet.add(`shared-form-submissions:${fId}`);
        }
        if (topicSet.size > 0) {
          broadcastTopics(...topicSet);
        }
        res.json({ submissions: result.submissions });
      } catch (error) {
        handleRouteError(res, error, 'Gagal menerapkan kondisi kustom pada respons.');
      }
    },
  );

  router.delete(
    '/submissions/:submissionId',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const submissionId = String(req.params.submissionId || '');
        const deleted = await deleteFormSubmissionDb(
          submissionId,
          req.user!.uid,
        );
        if (deleted) {
          broadcastTopics(
            `submissions:form:${deleted.formId}`,
            `shared-form-submissions:${deleted.formId}`,
            `form:${deleted.formId}`,
            `forms:mine:${deleted.formOwnerId}`,
            `submissions:mine:${deleted.userId}`,
            `dashboard:performance:${deleted.formOwnerId}`,
            `dashboard:performance:${deleted.userId}`,
            ...(deleted.submissionTargetId
              ? [
                  `submission-targets:form:${deleted.formId}`,
                  `shared-submission-targets:${deleted.formId}`,
                  `submission-targets:mine:${deleted.userId}`,
                  `my-submission-target:${deleted.formId}:${deleted.userId}`,
                ]
              : []),
            ...deleted.releasedListIds.map((listId) => `take-item:${listId}:items`),
          );
          void deleteCloudinaryAssetsForSubmission(
            deleted.formId,
            submissionId,
            deleted.storagePaths,
          );
          void deleteSensitiveFilesForSubmission(
            deleted.formId,
            submissionId,
            deleted.storagePaths,
          );
        }
        res.json({ ok: true });
      } catch (error) {
        handleRouteError(res, error, 'Gagal menghapus respons formulir.');
      }
    },
  );

  // ==========================================================================
  // Submission Targets
  // ==========================================================================
  router.get(
    '/submission-targets/mine',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const targets = await listMySubmissionTargetsDb(req.user!.uid);
        res.json({ targets });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memuat daftar target pengisian.');
      }
    },
  );

  router.get(
    '/forms/:formId/my-submission-target',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const state = await getMyFormSubmissionTargetStateDb(
          String(req.params.formId || ''),
          req.user!.uid,
        );
        res.json(state);
      } catch (error) {
        handleRouteError(res, error, 'Gagal memuat status target pengisian.');
      }
    },
  );

  router.get(
    '/forms/:formId/submission-targets',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const targets = await listFormSubmissionTargetsDb(
          String(req.params.formId || ''),
          req.user!.uid,
        );
        res.json({ targets });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memuat daftar target responden.');
      }
    },
  );

  router.post(
    '/forms/:formId/submission-targets',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const formId = String(req.params.formId || '');
        const created = await createSubmissionTargetDb({
          formId,
          userId: req.user!.uid,
          userName: String(req.body?.userName ?? req.user!.name ?? 'Pengguna'),
          targetQuantity: req.body?.targetQuantity,
          deadlineAt: req.body?.deadlineAt ?? null,
        });
        broadcastTopics(
          `submission-targets:form:${formId}`,
          `shared-submission-targets:${formId}`,
          `submission-targets:mine:${req.user!.uid}`,
          `my-submission-target:${formId}:${req.user!.uid}`,
          `dashboard:performance:${created.formOwnerId}`,
          `dashboard:performance:${req.user!.uid}`,
        );
        res.json({ target: created.target });
      } catch (error) {
        handleRouteError(res, error, 'Gagal membuat target pengisian.');
      }
    },
  );

  router.patch(
    '/submission-targets/:targetId',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const targetId = String(req.params.targetId || '');
        const updated = await updateSubmissionTargetDb({
          targetId,
          userId: req.user!.uid,
          targetQuantity: req.body?.targetQuantity,
          deadlineAt: req.body?.deadlineAt,
        });
        const formId = updated.target.formId;
        broadcastTopics(
          `submission-targets:form:${formId}`,
          `shared-submission-targets:${formId}`,
          `submission-targets:mine:${req.user!.uid}`,
          `my-submission-target:${formId}:${req.user!.uid}`,
          `dashboard:performance:${updated.formOwnerId}`,
          `dashboard:performance:${req.user!.uid}`,
        );
        res.json({ target: updated.target });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memperbarui target pengisian.');
      }
    },
  );

  router.post(
    '/submission-targets/:targetId/cancel',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const targetId = String(req.params.targetId || '');
        const cancelled = await cancelSubmissionTargetDb(targetId, req.user!.uid);
        broadcastTopics(
          `submission-targets:form:${cancelled.formId}`,
          `shared-submission-targets:${cancelled.formId}`,
          `submission-targets:mine:${req.user!.uid}`,
          `my-submission-target:${cancelled.formId}:${req.user!.uid}`,
          `dashboard:performance:${req.user!.uid}`,
          ...(cancelled.formOwnerId
            ? [`dashboard:performance:${cancelled.formOwnerId}`]
            : []),
        );
        res.json({ target: cancelled.target });
      } catch (error) {
        handleRouteError(res, error, 'Gagal membatalkan target pengisian.');
      }
    },
  );

  // ==========================================================================
  // Take Item Lists & Take Items
  // ==========================================================================
  router.get(
    '/take-items/mine',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const lists = await listUserTakeItemListsDb(req.user!.uid);
        res.json({ lists });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memuat daftar item.');
      }
    },
  );

  router.post('/take-items', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = await createTakeItemListDb(
        req.user!.uid,
        String(req.body?.ownerName ?? req.user!.name ?? 'Pengguna'),
        typeof req.body?.initialTitle === 'string'
          ? req.body.initialTitle
          : undefined,
        req.user!.email ?? '',
        req.body?.listMode,
      );
      broadcastTopics(`take-items:mine:${req.user!.uid}`);
      res.json({ id });
    } catch (error) {
      handleRouteError(res, error, 'Gagal membuat daftar item.');
    }
  });

  router.get(
    '/take-items/:listId',
    async (req: AuthRequest, res: Response) => {
      try {
        const list = await getTakeItemListByIdDb(String(req.params.listId || ''));
        res.json({ list });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memuat daftar item.');
      }
    },
  );

  router.put(
    '/take-items/:listId',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const listId = String(req.params.listId || '');
        await updateTakeItemListDb(listId, req.user!.uid, req.body ?? {});
        broadcastTopics(`take-item:${listId}`, `take-items:mine:${req.user!.uid}`);
        res.json({ ok: true });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memperbarui daftar item.');
      }
    },
  );

  router.delete(
    '/take-items/:listId',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const listId = String(req.params.listId || '');
        await deleteTakeItemListWithItemsDb(listId, req.user!.uid);
        broadcastTopics(
          `take-item:${listId}`,
          `take-item:${listId}:items`,
          `take-items:mine:${req.user!.uid}`,
        );
        res.json({ ok: true });
      } catch (error) {
        handleRouteError(res, error, 'Gagal menghapus daftar item.');
      }
    },
  );

  router.get(
    '/take-items/:listId/items',
    async (req: AuthRequest, res: Response) => {
      try {
        const items = await listTakeItemsDb(String(req.params.listId || ''));
        res.json({ items });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memuat daftar item.');
      }
    },
  );

  router.post(
    '/take-items/:listId/items',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const listId = String(req.params.listId || '');
        const labels = Array.isArray(req.body?.labels) ? req.body.labels : [];
        await addTakeItemsDb(
          listId,
          req.user!.uid,
          labels,
          Number(req.body?.startOrder) || 0,
          req.user!.email ?? '',
          Boolean(req.body?.isImport),
        );
        broadcastTopics(`take-item:${listId}:items`);
        res.json({ ok: true });
      } catch (error) {
        handleRouteError(res, error, 'Gagal menambahkan item.');
      }
    },
  );

  router.put(
    '/take-items/:listId/items/:itemId/label',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const listId = String(req.params.listId || '');
        await updateTakeItemLabelDb(
          listId,
          req.user!.uid,
          String(req.params.itemId || ''),
          req.body?.label,
        );
        broadcastTopics(`take-item:${listId}:items`);
        res.json({ ok: true });
      } catch (error) {
        handleRouteError(res, error, 'Gagal mengubah label item.');
      }
    },
  );

  router.delete(
    '/take-items/:listId/items/:itemId',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const listId = String(req.params.listId || '');
        const result = await deleteTakeItemDb(
          listId,
          req.user!.uid,
          String(req.params.itemId || ''),
        );
        const targetTopics =
          result.updatedTargets.length > 0 && result.affectedUserId
            ? [
                ...result.updatedTargets.flatMap((t) => [
                  `submission-targets:form:${t.formId}`,
                  `shared-submission-targets:${t.formId}`,
                  `my-submission-target:${t.formId}:${result.affectedUserId}`,
                  `dashboard:performance:${t.formOwnerId}`,
                ]),
                `submission-targets:mine:${result.affectedUserId}`,
                `dashboard:performance:${result.affectedUserId}`,
              ]
            : [];
        broadcastTopics(`take-item:${listId}:items`, ...targetTopics);
        res.json({ ok: true, updatedTargets: result.updatedTargets });
      } catch (error) {
        handleRouteError(res, error, 'Gagal menghapus item.');
      }
    },
  );

  router.post(
    '/take-items/:listId/items/:itemId/owner-release',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const listId = String(req.params.listId || '');
        const result = await ownerReleaseTakeItemDb(
          listId,
          req.user!.uid,
          String(req.params.itemId || ''),
        );
        const targetTopics =
          result.updatedTargets.length > 0 && result.releasedUserId
            ? [
                ...result.updatedTargets.flatMap((t) => [
                  `submission-targets:form:${t.formId}`,
                  `shared-submission-targets:${t.formId}`,
                  `my-submission-target:${t.formId}:${result.releasedUserId}`,
                  `dashboard:performance:${t.formOwnerId}`,
                ]),
                `submission-targets:mine:${result.releasedUserId}`,
                `dashboard:performance:${result.releasedUserId}`,
              ]
            : [];
        broadcastTopics(`take-item:${listId}:items`, ...targetTopics);
        res.json({ ok: true, updatedTargets: result.updatedTargets });
      } catch (error) {
        handleRouteError(res, error, 'Gagal melepas item.');
      }
    },
  );

  router.post(
    '/take-items/:listId/items/:itemId/take',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const listId = String(req.params.listId || '');
        const formId =
          typeof req.body?.formId === 'string' && req.body.formId.trim()
            ? req.body.formId.trim()
            : null;
        const result = await takeItemFromListDb({
          listId,
          itemId: String(req.params.itemId || ''),
          userId: req.user!.uid,
          userName: String(req.body?.userName ?? req.user!.name ?? 'Pengguna'),
          formId,
        });
        const targetTopics = result.updatedTargets.flatMap((t) => [
          `submission-targets:form:${t.formId}`,
          `shared-submission-targets:${t.formId}`,
          `my-submission-target:${t.formId}:${req.user!.uid}`,
          `dashboard:performance:${t.formOwnerId}`,
        ]);
        if (result.updatedTargets.length > 0) {
          targetTopics.push(
            `submission-targets:mine:${req.user!.uid}`,
            `dashboard:performance:${req.user!.uid}`,
          );
        }
        broadcastTopics(`take-item:${listId}:items`, ...targetTopics);
        res.json({ ok: true, updatedTargets: result.updatedTargets });
      } catch (error) {
        handleRouteError(res, error, 'Gagal mengambil item.');
      }
    },
  );

  router.post(
    '/take-items/:listId/items/:itemId/release',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const listId = String(req.params.listId || '');
        const result = await releaseTakeItemDb({
          listId,
          itemId: String(req.params.itemId || ''),
          userId: req.user!.uid,
        });
        const targetTopics = result.updatedTargets.flatMap((t) => [
          `submission-targets:form:${t.formId}`,
          `shared-submission-targets:${t.formId}`,
          `my-submission-target:${t.formId}:${req.user!.uid}`,
          `dashboard:performance:${t.formOwnerId}`,
        ]);
        if (result.updatedTargets.length > 0) {
          targetTopics.push(
            `submission-targets:mine:${req.user!.uid}`,
            `dashboard:performance:${req.user!.uid}`,
          );
        }
        broadcastTopics(`take-item:${listId}:items`, ...targetTopics);
        res.json({ ok: true, updatedTargets: result.updatedTargets });
      } catch (error) {
        handleRouteError(res, error, 'Gagal melepas item.');
      }
    },
  );

  router.put(
    '/take-items/:listId/items/:itemId/config',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const listId = String(req.params.listId || '');
        await updateTakeItemConfigDb(
          listId,
          req.user!.uid,
          String(req.params.itemId || ''),
          req.body ?? {},
        );
        broadcastTopics(`take-item:${listId}:items`);
        res.json({ ok: true });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memperbarui konfigurasi item.');
      }
    },
  );

  router.post(
    '/take-items/:listId/items/:itemId/claim-multi',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const listId = String(req.params.listId || '');
        const rawQty = Number(req.body?.quantity);
        const quantity = Number.isFinite(rawQty)
          ? Math.max(0, Math.floor(rawQty))
          : 1;
        await claimMultiTakeItemDb({
          listId,
          itemId: String(req.params.itemId || ''),
          userId: req.user!.uid,
          userName: String(req.body?.userName ?? req.user!.name ?? 'Pengguna'),
          quantity,
        });
        broadcastTopics(`take-item:${listId}:items`);
        res.json({ ok: true });
      } catch (error) {
        handleRouteError(res, error, 'Gagal mengambil item.');
      }
    },
  );

  router.post(
    '/take-items/:listId/items/:itemId/release-multi',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const listId = String(req.params.listId || '');
        await releaseMultiTakeItemDb({
          listId,
          itemId: String(req.params.itemId || ''),
          userId: req.user!.uid,
        });
        broadcastTopics(`take-item:${listId}:items`);
        res.json({ ok: true });
      } catch (error) {
        handleRouteError(res, error, 'Gagal melepas item.');
      }
    },
  );

  // ==========================================================================
  // Live Sheet Shares (Owner Management + Public/Authenticated Viewer Endpoints)
  // ==========================================================================
  router.get(
    '/live-sheets/:formId/secret',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const secret = await getLiveSheetSecretDb(
          String(req.params.formId || ''),
          req.user!.uid,
        );
        res.json({ secret });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memuat konfigurasi Live Sheet.');
      }
    },
  );

  router.post(
    '/live-sheets/:formId/enable',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const formId = String(req.params.formId || '');
        const rawTarget = req.body?.target;
        const target =
          rawTarget === 'client'
            ? 'client'
            : rawTarget === 'partner'
              ? 'partner'
              : 'public';
        const shareToken = await enableLiveSheetShareDb({
          formId,
          ownerId: req.user!.uid,
          ownerEmail: req.user!.email ?? '',
          formTitle: String(req.body?.formTitle ?? 'Formulir Tanpa Judul'),
          target,
        });
        broadcastTopics(`live-sheet-secret:${formId}`, `shared-sheet-status:${formId}`);
        res.json({ shareToken });
      } catch (error) {
        handleRouteError(res, error, 'Gagal mengaktifkan bagikan Live Sheet.');
      }
    },
  );

  router.put(
    '/live-sheets/:formId/access-mode',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const formId = String(req.params.formId || '');
        await updateLiveSheetShareAccessModeDb({
          formId,
          ownerId: req.user!.uid,
          formTitle: String(req.body?.formTitle ?? 'Formulir Tanpa Judul'),
          accessMode:
            req.body?.accessMode === 'client' ? 'client' : 'public',
        });
        broadcastTopics(`live-sheet-secret:${formId}`, `shared-sheet-status:${formId}`);
        res.json({ ok: true });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memperbarui mode akses Live Sheet.');
      }
    },
  );

  router.post(
    '/live-sheets/:formId/disable',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const formId = String(req.params.formId || '');
        const rawTarget = req.body?.target;
        const target =
          rawTarget === 'client'
            ? 'client'
            : rawTarget === 'partner'
              ? 'partner'
              : 'public';
        await disableLiveSheetShareDb(formId, req.user!.uid, target);
        broadcastTopics(`live-sheet-secret:${formId}`, `shared-sheet-status:${formId}`);
        res.json({ ok: true });
      } catch (error) {
        handleRouteError(res, error, 'Gagal menonaktifkan tautan Live Sheet.');
      }
    },
  );

  router.post(
    '/live-sheets/:formId/regenerate',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const formId = String(req.params.formId || '');
        const rawTarget = req.body?.target;
        const target =
          rawTarget === 'client'
            ? 'client'
            : rawTarget === 'partner'
              ? 'partner'
              : 'public';
        const shareToken = await regenerateLiveSheetShareDb({
          formId,
          ownerId: req.user!.uid,
          ownerEmail: req.user!.email ?? '',
          formTitle: String(req.body?.formTitle ?? 'Formulir Tanpa Judul'),
          target,
        });
        broadcastTopics(`live-sheet-secret:${formId}`, `shared-sheet-status:${formId}`);
        res.json({ shareToken });
      } catch (error) {
        handleRouteError(res, error, 'Gagal membuat ulang tautan Live Sheet.');
      }
    },
  );

  router.get('/shared-sheets/:shareToken', async (req: AuthRequest, res: Response) => {
    try {
      const result = await getSharedLiveSheetByTokenDb(
        String(req.params.shareToken || ''),
      );
      res.json(result);
    } catch (error) {
      handleRouteError(res, error, 'Gagal memeriksa tautan Live Sheet.');
    }
  });

  router.post(
    '/shared-sheets/:shareToken/join',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const result = await registerLiveSheetViewerDb(
          String(req.params.shareToken || ''),
          req.user!.uid,
        );
        res.json(result);
      } catch (error) {
        handleRouteError(res, error, 'Gagal membuka tautan Live Sheet.');
      }
    },
  );

  router.get(
    '/shared-sheets/:shareToken/batch-group',
    async (req: AuthRequest, res: Response) => {
      try {
        const viewerUid = await resolveOptionalAuthUid(req);
        const group = await getSharedBatchGroupDb(
          String(req.params.shareToken || ''),
          viewerUid,
        );
        res.json({ group });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memuat sheet Live Sheet.');
      }
    },
  );

  router.get(
    '/shared-sheets/:shareToken/forms/:formId',
    async (req: AuthRequest, res: Response) => {
      try {
        const viewerUid = await resolveOptionalAuthUid(req);
        const form = await getSharedFormDb(
          String(req.params.shareToken || ''),
          String(req.params.formId || ''),
          viewerUid,
        );
        res.json({ form });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memuat formulir Live Sheet.');
      }
    },
  );

  router.get(
    '/shared-sheets/:shareToken/forms/:formId/questions',
    async (req: AuthRequest, res: Response) => {
      try {
        const viewerUid = await resolveOptionalAuthUid(req);
        const questions = await getSharedFormQuestionsDb(
          String(req.params.shareToken || ''),
          String(req.params.formId || ''),
          viewerUid,
        );
        res.json({ questions });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memuat pertanyaan Live Sheet.');
      }
    },
  );

  router.get(
    '/shared-sheets/:shareToken/forms/:formId/submissions',
    async (req: AuthRequest, res: Response) => {
      try {
        const viewerUid = await resolveOptionalAuthUid(req);
        const items = await getSharedFormSubmissionsDb(
          String(req.params.shareToken || ''),
          String(req.params.formId || ''),
          viewerUid,
        );
        res.json({ submissions: items });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memuat respons Live Sheet.');
      }
    },
  );

  router.patch(
    '/shared-sheets/:shareToken/submissions/bulk-approval',
    async (req: AuthRequest, res: Response) => {
      try {
        const viewer = await resolveOptionalAuthUser(req);
        const result = await bulkUpdateSharedSubmissionApprovalDb({
          shareToken: String(req.params.shareToken || ''),
          submissionIds: req.body?.submissionIds,
          decision: req.body?.decision,
          note: req.body?.note,
          stageId: req.body?.stageId,
          actorUid: viewer?.uid,
          actorName: viewer?.name,
        });
        const topicSet = new Set<string>();
        for (const item of result.updated) {
          topicSet.add(`submissions:form:${item.formId}`);
          topicSet.add(`shared-form-submissions:${item.formId}`);
          topicSet.add(`form:${item.formId}`);
          topicSet.add(`forms:mine:${item.formOwnerId}`);
          topicSet.add(`submissions:mine:${item.respondentUid}`);
          topicSet.add(`dashboard:performance:${item.formOwnerId}`);
          topicSet.add(`dashboard:performance:${item.respondentUid}`);
          if (item.submissionTargetId) {
            topicSet.add(`submission-targets:form:${item.formId}`);
            topicSet.add(`shared-submission-targets:${item.formId}`);
            topicSet.add(`submission-targets:mine:${item.respondentUid}`);
            topicSet.add(`my-submission-target:${item.formId}:${item.respondentUid}`);
          }
          for (const listId of item.releasedListIds ?? []) {
            topicSet.add(`take-item:${listId}:items`);
          }
        }
        if (topicSet.size > 0) {
          broadcastTopics(...topicSet);
        }
        res.json({
          updated: result.updated.map((item) => item.submission),
          failed: result.failed,
        });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memperbarui status Approvement massal.');
      }
    },
  );

  router.patch(
    '/shared-sheets/:shareToken/submissions/:submissionId/approval',
    async (req: AuthRequest, res: Response) => {
      try {
        const viewer = await resolveOptionalAuthUser(req);
        const result = await updateSharedSubmissionApprovalDb({
          shareToken: String(req.params.shareToken || ''),
          submissionId: String(req.params.submissionId || ''),
          decision: req.body?.decision,
          note: req.body?.note,
          stageId: req.body?.stageId,
          actorUid: viewer?.uid,
          actorName: viewer?.name,
        });
        broadcastTopics(
          `submissions:form:${result.formId}`,
          `shared-form-submissions:${result.formId}`,
          `form:${result.formId}`,
          `forms:mine:${result.formOwnerId}`,
          `submissions:mine:${result.respondentUid}`,
          `dashboard:performance:${result.formOwnerId}`,
          `dashboard:performance:${result.respondentUid}`,
          ...(result.submissionTargetId
            ? [
                `submission-targets:form:${result.formId}`,
                `shared-submission-targets:${result.formId}`,
                `submission-targets:mine:${result.respondentUid}`,
                `my-submission-target:${result.formId}:${result.respondentUid}`,
              ]
            : []),
          ...(result.releasedListIds ?? []).map((listId) => `take-item:${listId}:items`),
        );
        res.json({ submission: result.submission });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memperbarui status Approvement.');
      }
    },
  );

  router.patch(
    '/shared-sheets/:shareToken/submissions/custom-condition',
    async (req: AuthRequest, res: Response) => {
      try {
        const viewer = await resolveOptionalAuthUser(req);
        const result = await applySharedSubmissionCustomConditionDb({
          shareToken: String(req.params.shareToken || ''),
          submissionIds: req.body?.submissionIds,
          conditionId: req.body?.conditionId,
          note: req.body?.note,
          actorUid: viewer?.uid,
          actorName: viewer?.name,
        });
        const topicSet = new Set<string>();
        for (const fId of result.affectedFormIds) {
          topicSet.add(`submissions:form:${fId}`);
          topicSet.add(`shared-form-submissions:${fId}`);
        }
        if (topicSet.size > 0) {
          broadcastTopics(...topicSet);
        }
        res.json({ submissions: result.submissions });
      } catch (error) {
        handleRouteError(res, error, 'Gagal menerapkan kondisi kustom pada respons.');
      }
    },
  );

  router.get(
    '/shared-sheets/:shareToken/forms/:formId/submission-targets',
    async (req: AuthRequest, res: Response) => {
      try {
        const viewerUid = await resolveOptionalAuthUid(req);
        const targets = await getSharedFormSubmissionTargetsDb(
          String(req.params.shareToken || ''),
          String(req.params.formId || ''),
          viewerUid,
          resolveAuthorizedSharedSheet,
        );
        res.json({ targets });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memuat monitoring target responden.');
      }
    },
  );

  router.get(
    '/shared-sheets/:shareToken/take-items/:listId',
    async (req: AuthRequest, res: Response) => {
      try {
        const viewerUid = await resolveOptionalAuthUid(req);
        const list = await getSharedTakeItemListDb(
          String(req.params.shareToken || ''),
          String(req.params.listId || ''),
          viewerUid,
        );
        res.json({ list });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memuat status daftar item.');
      }
    },
  );

  router.get(
    '/shared-sheets/:shareToken/take-items/:listId/items',
    async (req: AuthRequest, res: Response) => {
      try {
        const viewerUid = await resolveOptionalAuthUid(req);
        const items = await getSharedTakeItemsDb(
          String(req.params.shareToken || ''),
          String(req.params.listId || ''),
          viewerUid,
        );
        res.json({ items });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memuat daftar status item.');
      }
    },
  );

  // ==========================================================================
  // Recaps, Recap Shares & Earnings Summary
  // ==========================================================================
  router.get('/earnings/summary', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const summary = await getUserEarningsSummaryDb(req.user!.uid);
      res.json(summary);
    } catch (error) {
      handleRouteError(res, error, 'Gagal memuat ringkasan pendapatan.');
    }
  });

  router.get('/recaps/mine', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const items = await listUserRecapsDb(req.user!.uid);
      res.json({ recaps: items });
    } catch (error) {
      handleRouteError(res, error, 'Gagal memuat daftar rekap.');
    }
  });

  router.post('/recaps', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = await createRecapDb({
        ownerId: req.user!.uid,
        ownerEmail: req.user!.email ?? '',
        ownerName:
          typeof req.body?.ownerName === 'string'
            ? req.body.ownerName
            : String(req.user!.name ?? ''),
        title: String(req.body?.title ?? ''),
        selectedFormIds: Array.isArray(req.body?.selectedFormIds)
          ? req.body.selectedFormIds
          : [],
        recapBasis: req.body?.recapBasis,
        formQuotas: req.body?.formQuotas,
        approvalFilter: req.body?.approvalFilter,
        conditionFilter: req.body?.conditionFilter,
      });
      res.json({ id });
    } catch (error) {
      handleRouteError(res, error, 'Gagal membuat rekapitulasi.');
    }
  });

  router.get(
    '/recaps/:recapId',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const recap = await getRecapByIdDb(
          String(req.params.recapId || ''),
          req.user!.uid,
        );
        res.json({ recap });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memuat detail rekap.');
      }
    },
  );

  router.patch(
    '/recaps/:recapId/title',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        await updateRecapTitleDb(
          String(req.params.recapId || ''),
          req.user!.uid,
          req.body?.title,
        );
        res.json({ ok: true });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memperbarui judul rekap.');
      }
    },
  );

  router.put(
    '/recaps/:recapId/fee-config',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        await updateRecapFeeConfigDb(
          String(req.params.recapId || ''),
          req.user!.uid,
          req.body?.feeConfig ?? {},
        );
        res.json({ ok: true });
      } catch (error) {
        handleRouteError(res, error, 'Gagal menyimpan konfigurasi fee rekap.');
      }
    },
  );

  router.put(
    '/recaps/:recapId/payment-statuses',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        await updateRecapPaymentStatusesDb(
          String(req.params.recapId || ''),
          req.user!.uid,
          req.body?.paymentStatuses ?? {},
        );
        res.json({ ok: true });
      } catch (error) {
        handleRouteError(res, error, 'Gagal menyimpan status pembayaran rekap.');
      }
    },
  );

  router.patch(
    '/recaps/:recapId/completion',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        if (typeof req.body?.isCompleted !== 'boolean') {
          res.status(400).json({ error: 'Status selesai tidak valid.' });
          return;
        }
        const recap = await updateRecapCompletionDb(
          String(req.params.recapId || ''),
          req.user!.uid,
          req.body.isCompleted,
        );
        res.json({ ok: true, recap });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memperbarui status selesai rekap.');
      }
    },
  );

  router.patch(
    '/recaps/:recapId/finance',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        if (typeof req.body?.inFinance !== 'boolean') {
          res.status(400).json({ error: 'Status keuangan tidak valid.' });
          return;
        }
        const recap = await updateRecapInFinanceDb(
          String(req.params.recapId || ''),
          req.user!.uid,
          req.body.inFinance,
        );
        res.json({ ok: true, recap });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memperbarui status rekap di Keuangan.');
      }
    },
  );

  router.delete(
    '/recaps/:recapId',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        await deleteRecapRecordDb(
          String(req.params.recapId || ''),
          req.user!.uid,
        );
        res.json({ ok: true });
      } catch (error) {
        handleRouteError(res, error, 'Gagal menghapus rekap.');
      }
    },
  );

  router.get(
    '/recap-shares/owned',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const shares = await listOwnedRecapSharesDb(req.user!.uid);
        res.json({ shares });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memuat bagikan rekap.');
      }
    },
  );

  router.get(
    '/recap-shares/incoming',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const shares = await listIncomingRecapSharesDb(req.user!.uid);
        res.json({ shares });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memuat rekap masuk.');
      }
    },
  );

  router.get(
    '/recap-shares/incoming/pending-count',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const count = await getPendingRecapShareCountDb(req.user!.uid);
        res.json({ count });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memuat jumlah rekap tertunda.');
      }
    },
  );

  router.post(
    '/recap-shares/send',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        await shareRecapToPartnersDb({
          recapId: String(req.body?.recapId ?? ''),
          ownerId: req.user!.uid,
          ownerName: String(req.body?.ownerName ?? req.user!.name ?? 'Kreator'),
          partners: Array.isArray(req.body?.partners) ? req.body.partners : [],
        });
        res.json({ ok: true });
      } catch (error) {
        handleRouteError(res, error, 'Gagal membagikan rekap ke partner.');
      }
    },
  );

  router.post(
    '/recap-shares/:shareId/respond',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        await respondToRecapShareDb(
          String(req.params.shareId || ''),
          req.user!.uid,
          String(req.body?.partnerName ?? req.user!.name ?? 'Partner'),
          req.body?.decision,
        );
        res.json({ ok: true });
      } catch (error) {
        handleRouteError(res, error, 'Gagal merespons bagikan rekap.');
      }
    },
  );

  router.put(
    '/recap-shares/:shareId/fee-config',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        await updateRecapShareFeeConfigDb(
          String(req.params.shareId || ''),
          req.user!.uid,
          req.body?.feeConfig ?? {},
        );
        res.json({ ok: true });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memperbarui fee rekap bagikan.');
      }
    },
  );

  router.put(
    '/recap-shares/:shareId/payment-statuses',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        await updateRecapSharePaymentStatusesDb(
          String(req.params.shareId || ''),
          req.user!.uid,
          req.body?.paymentStatuses ?? {},
        );
        res.json({ ok: true });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memperbarui status pembayaran rekap bagikan.');
      }
    },
  );

  router.patch(
    '/recap-shares/:shareId/completion',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        if (typeof req.body?.isCompleted !== 'boolean') {
          res.status(400).json({ error: 'Status selesai tidak valid.' });
          return;
        }
        const share = await updateRecapShareCompletionDb(
          String(req.params.shareId || ''),
          req.user!.uid,
          req.body.isCompleted,
        );
        res.json({ ok: true, share });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memperbarui status selesai rekap bagikan.');
      }
    },
  );

  router.patch(
    '/recap-shares/:shareId/finance',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        if (typeof req.body?.inFinance !== 'boolean') {
          res.status(400).json({ error: 'Status keuangan tidak valid.' });
          return;
        }
        const share = await updateRecapShareInFinanceDb(
          String(req.params.shareId || ''),
          req.user!.uid,
          req.body.inFinance,
        );
        res.json({ ok: true, share });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memperbarui status rekap bagikan di Keuangan.');
      }
    },
  );

  router.post(
    '/finance/pull-recaps',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const result = await pullRecapsIntoFinanceDb(
          req.user!.uid,
          req.body?.recapIds,
          req.body?.shareIds,
        );
        res.json({ ok: true, ...result });
      } catch (error) {
        handleRouteError(res, error, 'Gagal menarik rekapitulasi ke Keuangan.');
      }
    },
  );

  router.delete(
    '/recap-shares/:shareId',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        await revokeRecapShareDb(
          String(req.params.shareId || ''),
          req.user!.uid,
        );
        res.json({ ok: true });
      } catch (error) {
        handleRouteError(res, error, 'Gagal mencabut bagikan rekap.');
      }
    },
  );

  // ==========================================================================
  // Personal / Standalone Payments
  // ==========================================================================
  router.get(
    '/personal-payments/mine',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const payments = await listUserPersonalPaymentsDb(req.user!.uid);
        res.json({ payments });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memuat daftar pembayaran personal.');
      }
    },
  );

  router.post(
    '/personal-payments',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const payment = await createPersonalPaymentDb({
          ownerId: req.user!.uid,
          ownerName: String(req.user!.name ?? ''),
          title: req.body?.title,
          category: req.body?.category,
          note: req.body?.note,
          paymentMode: req.body?.paymentMode,
          recipients: req.body?.recipients,
        });
        res.json({ payment });
      } catch (error) {
        handleRouteError(res, error, 'Gagal membuat pembayaran personal.');
      }
    },
  );

  router.patch(
    '/personal-payments/:paymentId',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const payment = await updatePersonalPaymentDb(
          String(req.params.paymentId || ''),
          req.user!.uid,
          {
            title: req.body?.title,
            category: req.body?.category,
            note: req.body?.note,
          },
        );
        res.json({ payment });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memperbarui pembayaran personal.');
      }
    },
  );

  router.put(
    '/personal-payments/:paymentId/recipients',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const payment = await updatePersonalPaymentRecipientsDb(
          String(req.params.paymentId || ''),
          req.user!.uid,
          req.body?.recipients,
        );
        res.json({ payment });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memperbarui penerima pembayaran personal.');
      }
    },
  );

  router.patch(
    '/personal-payments/:paymentId/completion',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        if (typeof req.body?.isCompleted !== 'boolean') {
          res.status(400).json({ error: 'Status selesai tidak valid.' });
          return;
        }
        const payment = await updatePersonalPaymentCompletionDb(
          String(req.params.paymentId || ''),
          req.user!.uid,
          req.body.isCompleted,
        );
        res.json({ ok: true, payment });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memperbarui status selesai pembayaran personal.');
      }
    },
  );

  router.delete(
    '/personal-payments/:paymentId',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        await deletePersonalPaymentDb(
          String(req.params.paymentId || ''),
          req.user!.uid,
        );
        res.json({ ok: true });
      } catch (error) {
        handleRouteError(res, error, 'Gagal menghapus pembayaran personal.');
      }
    },
  );

  // ==========================================================================
  // Payment Proofs (Bukti Pembayaran)
  // ==========================================================================
  router.get(
    '/payment-proofs',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const result = await listPaymentProofsForSourceDb(
          req.user!.uid,
          req.query.sourceType,
          req.query.sourceId,
        );
        res.json(result);
      } catch (error) {
        handleRouteError(res, error, 'Gagal memuat daftar bukti pembayaran.');
      }
    },
  );

  router.get(
    '/payment-proofs/received',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const rawRole = typeof req.query.role === 'string' ? req.query.role : '';
        const role =
          rawRole === 'owner' || rawRole === 'partner' || rawRole === 'personal'
            ? rawRole
            : undefined;
        const sourceId =
          typeof req.query.sourceId === 'string' ? req.query.sourceId : undefined;
        const ledgerId =
          typeof req.query.ledgerId === 'string' ? req.query.ledgerId : undefined;

        const proofs = await listSharedPaymentProofsForUserDb(req.user!.uid, {
          role,
          sourceId,
          ledgerId,
        });
        res.json({ proofs });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memuat bukti pembayaran yang dibagikan.');
      }
    },
  );

  router.patch(
    '/payment-proofs/:proofId',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const proof = await updatePaymentProofDb(
          String(req.params.proofId || ''),
          req.user!.uid,
          {
            sharedWithRecipient: req.body?.sharedWithRecipient,
            caption: req.body?.caption,
          },
        );
        res.json({ proof });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memperbarui bukti pembayaran.');
      }
    },
  );

  router.delete(
    '/payment-proofs/:proofId',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        await deletePaymentProofDb(
          String(req.params.proofId || ''),
          req.user!.uid,
        );
        res.json({ ok: true });
      } catch (error) {
        handleRouteError(res, error, 'Gagal menghapus bukti pembayaran.');
      }
    },
  );

  router.get(
    '/payment-proofs/:proofId/file',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const file = await getPaymentProofFileForViewerDb(
          String(req.params.proofId || ''),
          req.user!.uid,
        );
        const safeDispositionName = file.fileName
          .replace(/[\r\n"\\]/g, '_')
          .slice(0, 180);
        res.setHeader('Content-Type', file.contentType);
        res.setHeader(
          'Content-Disposition',
          `inline; filename="${safeDispositionName}"`,
        );
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'private, no-store');
        res.send(file.buffer);
      } catch (error) {
        handleRouteError(res, error, 'Gagal membuka file bukti pembayaran.');
      }
    },
  );

  // ==========================================================================
  // Notifications
  // ==========================================================================
  router.get('/notifications', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const rawLimit = Number(req.query.limit);
      const limitCount =
        Number.isFinite(rawLimit) && rawLimit > 0 ? rawLimit : 40;
      const result = await listUserNotificationsDb(req.user!.uid, limitCount);
      res.json(result);
    } catch (error) {
      handleRouteError(res, error, 'Gagal memuat notifikasi.');
    }
  });

  router.post(
    '/notifications/read-all',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        await markAllNotificationsReadDb(req.user!.uid);
        res.json({ ok: true });
      } catch (error) {
        handleRouteError(res, error, 'Gagal menandai semua notifikasi.');
      }
    },
  );

  router.post(
    '/notifications/:notificationId/read',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        await markNotificationReadDb(
          req.user!.uid,
          String(req.params.notificationId || ''),
        );
        res.json({ ok: true });
      } catch (error) {
        handleRouteError(res, error, 'Gagal menandai notifikasi telah dibaca.');
      }
    },
  );

  // ==========================================================================
  // Storage Monitoring (Alert Recipient / Owner Only)
  // ==========================================================================
  router.get(
    '/admin/storage-status',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        if (!isStorageAlertRecipientEmail(req.user?.email)) {
          res.status(403).json({
            error: 'Hanya akun penerima peringatan yang dapat melihat status penyimpanan.',
          });
          return;
        }
        const snapshot = await collectStorageStatusSnapshot();
        res.json({ status: snapshot });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memeriksa status penyimpanan.');
      }
    },
  );

  router.post(
    '/admin/storage-status/check',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        if (!isStorageAlertRecipientEmail(req.user?.email)) {
          res.status(403).json({
            error: 'Hanya akun penerima peringatan yang dapat memicu pemeriksaan penyimpanan.',
          });
          return;
        }
        const result = await checkStorageAndNotifyIfNeeded({ force: true });
        res.json({
          status: result.snapshot,
          alertsCreated: result.alertsCreated,
        });
      } catch (error) {
        handleRouteError(res, error, 'Gagal menjalankan pemeriksaan penyimpanan.');
      }
    },
  );

  // ==========================================================================
  // System Maintenance Mode (Public Status + Admin Control)
  // ==========================================================================
  router.get('/maintenance/status', async (_req: AuthRequest, res: Response) => {
    try {
      const status = await getMaintenanceStateDb();
      res.json({ status });
    } catch (error) {
      handleRouteError(res, error, 'Gagal memeriksa status pemeliharaan.');
    }
  });

  router.post(
    '/admin/maintenance',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        if (!isMaintenanceAdminEmail(req.user?.email)) {
          res.status(403).json({
            error: 'Hanya akun admin yang dapat mengatur mode pemeliharaan.',
          });
          return;
        }
        const status = await updateMaintenanceStateDb({
          action: req.body?.action,
          actorEmail: String(req.user?.email ?? ''),
          durationMinutes: req.body?.durationMinutes ?? 15,
          message: req.body?.message,
        });
        broadcastTopics('system:maintenance');
        res.json({ status });
      } catch (error) {
        handleRouteError(res, error, 'Gagal memperbarui mode pemeliharaan.');
      }
    },
  );

  // ==========================================================================
  // Dev-Only Dummy Seed (In-Memory Dummy DB Mode Only)
  // ==========================================================================
  router.post(
    '/dev/seed-recap-finance',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      if (!isDummyDbMode() || process.env.NODE_ENV === 'production') {
        res.status(404).json({ error: 'Endpoint tidak ditemukan.' });
        return;
      }
      try {
        const uid = req.user!.uid;
        const result = await seedRecapAndFinanceDummyForUserDb(db, {
          uid,
          name: typeof req.user?.name === 'string' && req.user.name.trim()
            ? req.user.name
            : 'Kreator',
          email: req.user?.email ?? '',
        });
        broadcastTopics(
          `forms:mine:${uid}`,
          `dashboard:performance:${uid}`,
          `notifications:${uid}`,
        );
        res.json({ ok: true, seeded: result.seeded });
      } catch (error) {
        handleRouteError(res, error, 'Gagal mengisi data dummy rekapitulasi dan keuangan.');
      }
    },
  );

  // ==========================================================================
  // Realtime SSE Stream (Server-Sent Events)
  // ==========================================================================
  router.post('/realtime/stream', async (req: AuthRequest, res: Response) => {
    try {
      const rawSubs = Array.isArray(req.body?.subscriptions)
        ? (req.body.subscriptions as Array<{ topic?: unknown; shareToken?: unknown }>)
        : [];
      const subscriptions = rawSubs
        .filter((item) => item && typeof item.topic === 'string')
        .map((item) => ({
          topic: String(item.topic),
          shareToken:
            typeof item.shareToken === 'string' && item.shareToken.trim()
              ? item.shareToken.trim()
              : undefined,
        }));

      if (subscriptions.length === 0) {
        res.status(400).json({ error: 'Topik real-time tidak boleh kosong.' });
        return;
      }

      const viewerUid = await resolveOptionalAuthUid(req);
      const registrations = await authorizeRealtimeTopicsDb(subscriptions, viewerUid);

      if (registrations.length === 0) {
        res.status(viewerUid ? 403 : 401).json({
          error: viewerUid
            ? 'Tidak ada topik real-time yang diizinkan.'
            : 'Autentikasi diperlukan untuk langganan real-time ini.',
        });
        return;
      }

      registerSseClient(res, registrations);
    } catch (error) {
      handleRouteError(res, error, 'Gagal membuka koneksi real-time.');
    }
  });

  return router;
}
