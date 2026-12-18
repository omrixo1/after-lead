/** API messages (USERS_TEAM_API_MESSAGES): `code` -> FR/EN/AR, merged into API_MESSAGES. */
export const USERS_TEAM_API_MESSAGES = {
  'team.unknownTeam': {
    fr: 'Équipe inconnue',
    en: 'Unknown team',
    ar: 'فريق غير معروف',
  },
  'team.deleteDisabled': {
    fr: 'Un employé n’est jamais supprimé : désactivez-le pour bloquer sa connexion (l’historique est conservé).',
    en: 'An employee is never deleted: deactivate them to block their login (history is kept).',
    ar: 'لا يُحذف الموظف أبدًا: عطّله لمنع دخوله (يُحتفظ بالسجل).',
  },
  'team.phoneRequired': {
    fr: 'Le téléphone est obligatoire : il sert d’identifiant de connexion.',
    en: 'The phone number is required: it is the login.',
    ar: 'رقم الهاتف إلزامي: فهو معرّف تسجيل الدخول.',
  },
  'team.contactRequired': {
    fr: 'Gardez au moins un identifiant de connexion : téléphone ou e-mail.',
    en: 'Keep at least one login: phone or e-mail.',
    ar: 'احتفظ بمعرّف دخول واحد على الأقل: الهاتف أو البريد الإلكتروني.',
  },
  'team.sharedAccount': {
    fr: 'Ce compte appartient aussi à un autre espace de travail : ses identifiants ne peuvent pas être modifiés ici.',
    en: 'This account also belongs to another workspace: its login details cannot be changed here.',
    ar: 'هذا الحساب ينتمي أيضًا إلى مساحة عمل أخرى: لا يمكن تعديل بيانات دخوله من هنا.',
  },
  'team.invitationsDisabled': {
    fr: 'Les invitations sont désactivées : ajoutez l’employé directement (téléphone + mot de passe).',
    en: 'Invitations are turned off: add the employee directly (phone + password).',
    ar: 'الدعوات معطّلة: أضف الموظف مباشرة (الهاتف + كلمة المرور).',
  },
  'team.phoneTaken': {
    fr: 'Ce numéro de téléphone est déjà utilisé par un autre compte.',
    en: 'This phone number is already used by another account.',
    ar: 'رقم الهاتف هذا مستخدم بالفعل في حساب آخر.',
  },
  'team.emailTaken': {
    fr: 'Cette adresse e-mail est déjà utilisée par un autre compte.',
    en: 'This email address is already used by another account.',
    ar: 'عنوان البريد الإلكتروني هذا مستخدم بالفعل في حساب آخر.',
  },
  'team.teamRequired': {
    fr: 'Choisissez au moins une équipe.',
    en: 'Choose at least one team.',
    ar: 'اختر فريقًا واحدًا على الأقل.',
  },
  'team.passwordTooShort': {
    fr: 'Le mot de passe doit contenir au moins 8 caractères.',
    en: 'The password must be at least 8 characters.',
    ar: 'يجب أن تحتوي كلمة المرور على 8 أحرف على الأقل.',
  },
  'team.employeeNameRequired': {
    fr: 'Le nom est obligatoire.',
    en: 'The name is required.',
    ar: 'الاسم إلزامي.',
  },
  'team.invalidRole': {
    fr: 'Rôle non autorisé pour un employé.',
    en: 'Role not allowed for an employee.',
    ar: 'دور غير مسموح به لموظف.',
  },
  'team.noAppAccess': {
    fr: 'Ce membre n’a pas d’accès à l’application : donnez-lui d’abord un accès (téléphone + mot de passe).',
    en: 'This member has no app access: give them access first (phone + password).',
    ar: 'هذا العضو ليس لديه وصول إلى التطبيق: امنحه وصولًا أولًا (هاتف + كلمة مرور).',
  },
  'team.alreadyHasAccess': {
    fr: 'Ce membre a déjà un accès à l’application.',
    en: 'This member already has app access.',
    ar: 'هذا العضو لديه وصول إلى التطبيق بالفعل.',
  },
  'team.alreadyMember': {
    fr: 'Cet utilisateur est déjà membre de l’espace.',
    en: 'This user is already a member of the workspace.',
    ar: 'هذا المستخدم عضو بالفعل في مساحة العمل.',
  },
  'team.belongsToOtherCompany': {
    fr: 'Ce compte appartient déjà à une autre entreprise. Utilisez un autre numéro ou e-mail.',
    en: 'This account already belongs to another company. Use a different phone number or email.',
    ar: 'هذا الحساب ينتمي بالفعل إلى شركة أخرى. استخدم رقمًا أو بريدًا آخر.',
  },
  'team.invitePending': {
    fr: 'Une invitation est déjà en attente pour cet email.',
    en: 'An invitation is already pending for this email.',
    ar: 'توجد دعوة معلّقة بالفعل لهذا البريد.',
  },
  'team.inviteNotFound': {
    fr: 'Invitation introuvable',
    en: 'Invitation not found',
    ar: 'الدعوة غير موجودة',
  },
  'team.inviteAlreadyHandled': {
    fr: 'Invitation déjà traitée',
    en: 'Invitation already handled',
    ar: 'تمت معالجة الدعوة بالفعل',
  },
  'team.inviteInvalidOrUsed': {
    fr: 'Invitation invalide ou déjà utilisée',
    en: 'Invitation invalid or already used',
    ar: 'دعوة غير صالحة أو مستخدمة بالفعل',
  },
  'team.inviteExpired': {
    fr: 'Invitation expirée',
    en: 'Invitation expired',
    ar: 'انتهت صلاحية الدعوة',
  },
  'team.platformCannotJoinMerchant': {
    fr: 'Compte After Lead : impossible de rejoindre un espace marchand.',
    en: 'After Lead account: cannot join a merchant workspace.',
    ar: 'حساب After Lead: لا يمكن الانضمام إلى مساحة تاجر.',
  },
  'team.passwordRequiredToCreate': {
    fr: 'Mot de passe requis pour créer le compte',
    en: 'Password required to create the account',
    ar: 'كلمة المرور مطلوبة لإنشاء الحساب',
  },
  'team.youAlreadyMember': {
    fr: 'Vous êtes déjà membre de cet espace',
    en: 'You are already a member of this workspace',
    ar: 'أنت عضو بالفعل في هذه المساحة',
  },
  'team.cannotChangeOwnRole': {
    fr: 'Vous ne pouvez pas modifier votre propre rôle',
    en: 'You cannot change your own role',
    ar: 'لا يمكنك تغيير دورك بنفسك',
  },
  'team.cannotDisableSelf': {
    fr: 'Vous ne pouvez pas désactiver votre propre compte',
    en: 'You cannot disable your own account',
    ar: 'لا يمكنك تعطيل حسابك بنفسك',
  },
  'team.lastAdmin': {
    fr: 'Impossible : c’est le dernier administrateur de l’espace.',
    en: 'Impossible: this is the last administrator of the workspace.',
    ar: 'مستحيل: هذا آخر مسؤول في مساحة العمل.',
  },
  'team.cannotDeleteSelf': {
    fr: 'Vous ne pouvez pas supprimer votre propre compte',
    en: 'You cannot delete your own account',
    ar: 'لا يمكنك حذف حسابك بنفسك',
  },
  'team.replacementUnknown': {
    fr: 'Remplaçant inconnu ou inactif',
    en: 'Replacement unknown or inactive',
    ar: 'البديل غير معروف أو غير نشط',
  },
  'team.nameRequired': {
    fr: 'Nom d’équipe requis',
    en: 'Team name required',
    ar: 'اسم الفريق مطلوب',
  },
  'team.unknownMember': {
    fr: 'Membre inconnu',
    en: 'Unknown member',
    ar: 'عضو غير معروف',
  },
  'team.unknownStage': {
    fr: 'Étape inconnue',
    en: 'Unknown stage',
    ar: 'مرحلة غير معروفة',
  },
  'team.teamNotFound': {
    fr: 'Équipe introuvable',
    en: 'Team not found',
    ar: 'الفريق غير موجود',
  },
  'team.ownerOnlyManageOwner': {
    fr: 'Seul le propriétaire peut gérer le rôle OWNER',
    en: 'Only the owner can manage the OWNER role',
    ar: 'فقط المالك يمكنه إدارة دور OWNER',
  },
  'team.insufficientPermission': {
    fr: 'Permission insuffisante',
    en: 'Insufficient permission',
    ar: 'صلاحية غير كافية',
  },
  'team.mustKeepOneOwner': {
    fr: 'L’espace doit conserver au moins un OWNER actif',
    en: 'The workspace must keep at least one active OWNER',
    ar: 'يجب أن تحتفظ المساحة بمالك نشط واحد على الأقل',
  },
  'users.appearanceAdminOnly': {
    fr: 'Seuls le propriétaire et les administrateurs peuvent définir l’apparence par défaut de l’équipe',
    en: 'Only the owner and administrators can set the team default appearance',
    ar: 'فقط المالك والمسؤولون يمكنهم تعيين المظهر الافتراضي للفريق',
  },
  'users.workspaceNotFound': {
    fr: 'Espace de travail introuvable',
    en: 'Workspace not found',
    ar: 'مساحة العمل غير موجودة',
  },
  'users.navAdminOnly': {
    fr: 'Seuls le propriétaire et les administrateurs peuvent configurer la navigation',
    en: 'Only the owner and administrators can configure navigation',
    ar: 'فقط المالك والمسؤولون يمكنهم ضبط التنقل',
  },
  'users.currentPasswordWrong': {
    fr: 'Mot de passe actuel incorrect',
    en: 'Current password is incorrect',
    ar: 'كلمة المرور الحالية غير صحيحة',
  },
  'users.emailAlreadyYours': {
    fr: 'Cette adresse est déjà associée à votre compte',
    en: 'This address is already linked to your account',
    ar: 'هذا العنوان مرتبط بحسابك بالفعل',
  },
  'users.emailInUse': {
    fr: 'Cette adresse e-mail est déjà utilisée',
    en: 'This email address is already in use',
    ar: 'عنوان البريد مستخدم بالفعل',
  },
  'users.invalidEmail': {
    fr: 'Adresse e-mail invalide',
    en: 'Invalid email address',
    ar: 'عنوان بريد غير صالح',
  },
  'users.noChangeProvided': {
    fr: 'Aucune modification fournie',
    en: 'No change provided',
    ar: 'لم يُقدَّم أي تعديل',
  },
  'users.passwordMustDiffer': {
    fr: 'Le nouveau mot de passe doit être différent',
    en: 'The new password must be different',
    ar: 'يجب أن تختلف كلمة المرور الجديدة',
  },
  'users.cannotRevokeActiveSession': {
    fr: 'Impossible de révoquer la session active depuis cet écran',
    en: 'Cannot revoke the active session from this screen',
    ar: 'لا يمكن إلغاء الجلسة النشطة من هذه الشاشة',
  },
  'users.sessionNotFound': {
    fr: 'Session introuvable',
    en: 'Session not found',
    ar: 'الجلسة غير موجودة',
  },
  'users.invalidTnPhone': {
    fr: 'Numéro tunisien invalide : 8 chiffres attendus (ex. 98 123 456)',
    en: 'Invalid Tunisian number: 8 digits expected (e.g. 98 123 456)',
    ar: 'رقم تونسي غير صالح: يُتوقع 8 أرقام (مثل 98 123 456)',
  },
  'users.fullNameLength': {
    fr: 'Le nom complet doit contenir entre 2 et 120 caractères',
    en: 'Full name must be between 2 and 120 characters',
    ar: 'يجب أن يتراوح الاسم الكامل بين 2 و 120 حرفًا',
  },
  'users.jobTitleTooLong': {
    fr: 'Poste trop long (80 caractères max)',
    en: 'Job title too long (80 characters max)',
    ar: 'المسمى الوظيفي طويل جدًا (80 حرفًا كحد أقصى)',
  },
  'users.invalidImageType': {
    fr: 'Image invalide : PNG, JPEG ou WebP attendu',
    en: 'Invalid image: PNG, JPEG or WebP expected',
    ar: 'صورة غير صالحة: يُتوقع PNG أو JPEG أو WebP',
  },
  'users.imageTooLarge': {
    fr: 'Image trop lourde (300 Ko max après recadrage)',
    en: 'Image too large (300 KB max after crop)',
    ar: 'الصورة كبيرة جدًا (300 ك.ب كحد أقصى بعد القص)',
  },
  'users.verifyLinkInvalid': {
    fr: 'Lien de vérification invalide',
    en: 'Invalid verification link',
    ar: 'رابط التحقق غير صالح',
  },
  'users.verifyLinkExpired': {
    fr: 'Lien de vérification expiré — refaites la demande',
    en: 'Verification link expired — request a new one',
    ar: 'انتهت صلاحية رابط التحقق — أعد الطلب',
  },
  'users.passwordMin10': {
    fr: 'Le mot de passe doit contenir au moins 10 caractères',
    en: 'Password must be at least 10 characters',
    ar: 'يجب أن تحتوي كلمة المرور على 10 أحرف على الأقل',
  },
  'users.passwordLetterDigit': {
    fr: 'Le mot de passe doit contenir au moins une lettre et un chiffre',
    en: 'Password must include at least one letter and one digit',
    ar: 'يجب أن تحتوي كلمة المرور على حرف ورقم على الأقل',
  },
  'users.ownerOnlySecurity': {
    fr: 'Seul le propriétaire peut modifier ce réglage de sécurité',
    en: 'Only the owner can change this security setting',
    ar: 'فقط المالك يمكنه تعديل إعداد الأمان هذا',
  },
  'users.lastOwnerTransferFirst': {
    fr: 'Vous êtes le dernier propriétaire : transférez d’abord la propriété à un autre membre',
    en: 'You are the last owner: transfer ownership to another member first',
    ar: 'أنت المالك الأخير: انقل الملكية إلى عضو آخر أولًا',
  },
  'users.ownerOnlyTransfer': {
    fr: 'Seul le propriétaire peut transférer la propriété',
    en: 'Only the owner can transfer ownership',
    ar: 'فقط المالك يمكنه نقل الملكية',
  },
  'users.targetMemberNotFound': {
    fr: 'Membre cible introuvable',
    en: 'Target member not found',
    ar: 'العضو المستهدف غير موجود',
  },
  'users.chooseOtherMember': {
    fr: 'Choisissez un autre membre',
    en: 'Choose another member',
    ar: 'اختر عضوًا آخر',
  },
} as const
