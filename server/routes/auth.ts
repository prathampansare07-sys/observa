import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { User, Workspace } from '../models/index.ts';
import type { UserRole } from '../models/index.ts';
import {
  requireAuth,
  requireDb,
  requireRoles,
  type AuthenticatedRequest,
} from '../middleware/auth.ts';
import { asyncHandler, HttpError } from '../middleware/errorHandler.ts';
import { recordActivity } from '../services/activity.ts';
import {
  clearAuthCookie,
  isValidObjectId,
  setAuthCookie,
  signAuthToken,
  slugify,
} from '../utils/security.ts';

const router = Router();

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(100),
  email: z.string().trim().email('Enter a valid email address.').toLowerCase(),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters.')
    .max(128),
  workspaceName: z.string().trim().min(2).max(80).optional(),
});

const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.').toLowerCase(),
  password: z.string().min(1, 'Password is required.').max(128),
});

const profileSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  title: z.string().trim().min(1).max(80).optional(),
  preferences: z
    .object({
      defaultTimeRange: z.enum(['1h', '24h', '7d', '30d']).optional(),
      density: z.enum(['comfortable', 'compact']).optional(),
      inAppAlerts: z.boolean().optional(),
      incidentToasts: z.boolean().optional(),
      minAlertSeverity: z.enum(['low', 'medium', 'high', 'critical']).optional(),
    })
    .optional(),
});

const passwordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required.'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters.').max(128),
});

const workspaceCreateSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(300).optional(),
  defaultEnvironment: z.enum(['development', 'staging', 'production']).optional(),
});

const workspaceUpdateSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  description: z.string().trim().max(300).optional(),
  defaultEnvironment: z.enum(['development', 'staging', 'production']).optional(),
  retentionDays: z.number().int().min(7).max(365).optional(),
});

const roleUpdateSchema = z.object({
  role: z.enum(['admin', 'developer', 'support', 'viewer']),
});

router.post(
  '/register',
  requireDb,
  asyncHandler(async (req, res) => {
    const data = registerSchema.parse(req.body);
    const existing = await User.findOne({ email: data.email }).lean();
    if (existing) {
      throw new HttpError(409, 'An account with this email already exists.');
    }

    // Each registering user creates and owns their own isolated workspace as Administrator
    const role: UserRole = 'admin';

    const baseSlug = slugify(data.workspaceName || `${data.name}-workspace`) || 'workspace';
    const existingSlug = await Workspace.findOne({ slug: baseSlug }).lean();
    const finalSlug = existingSlug ? `${baseSlug}-${Date.now().toString(36).slice(-4)}` : baseSlug;

    const workspace = await Workspace.create({
      name: data.workspaceName || `${data.name}'s Workspace`,
      slug: finalSlug,
      description: 'Primary observability workspace',
      defaultEnvironment: 'production',
      retentionDays: 30,
    });

    const passwordHash = await bcrypt.hash(data.password, 12);
    const user = await User.create({
      name: data.name,
      email: data.email,
      passwordHash,
      role,
      workspaceIds: [workspace._id],
      activeWorkspaceId: workspace._id,
      title: role === 'admin' ? 'Workspace Administrator' : 'Software Engineer',
      lastLoginAt: new Date(),
    });

    workspace.ownerId = user._id;
    await workspace.save();

    const token = signAuthToken({
      sub: user._id.toString(),
      email: user.email,
      role: user.role,
      workspaceId: workspace._id.toString(),
    });
    setAuthCookie(res, token);

    await recordActivity({
      workspaceId: workspace._id,
      userId: user._id,
      userName: user.name,
      userEmail: user.email,
      action: 'auth.register',
      category: 'auth',
      description: `Registered account and created workspace "${workspace.name}" (${role}).`,
    });

    res.status(201).json({
      token,
      user: user.toJSON(),
      workspace: workspace.toJSON(),
      workspaces: [workspace.toJSON()],
    });
  })
);

router.post(
  '/login',
  requireDb,
  asyncHandler(async (req, res) => {
    const data = loginSchema.parse(req.body);
    const user = await User.findOne({ email: data.email }).select('+passwordHash').exec();
    if (!user) {
      throw new HttpError(401, 'Invalid email or password.');
    }

    const valid = await bcrypt.compare(data.password, user.passwordHash);
    if (!valid) {
      throw new HttpError(401, 'Invalid email or password.');
    }

    user.lastLoginAt = new Date();
    await user.save();

    const workspaces = await Workspace.find({ _id: { $in: user.workspaceIds } }).sort({ createdAt: 1 }).exec();
    const activeWorkspace =
      workspaces.find((w) => w._id.toString() === user.activeWorkspaceId.toString()) ||
      workspaces[0];

    if (!activeWorkspace) {
      throw new HttpError(500, 'No workspace associated with this account.');
    }

    const token = signAuthToken({
      sub: user._id.toString(),
      email: user.email,
      role: user.role,
      workspaceId: activeWorkspace._id.toString(),
    });
    setAuthCookie(res, token);

    await recordActivity({
      workspaceId: activeWorkspace._id,
      userId: user._id,
      userName: user.name,
      userEmail: user.email,
      action: 'auth.login',
      category: 'auth',
      description: `Signed in to workspace "${activeWorkspace.name}".`,
    });

    res.json({
      token,
      user: user.toJSON(),
      workspace: activeWorkspace.toJSON(),
      workspaces: workspaces.map((w) => w.toJSON()),
    });
  })
);

router.post('/logout', (_req, res) => {
  clearAuthCookie(res);
  res.json({ ok: true });
});

router.get(
  '/me',
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const workspaces = await Workspace.find({ _id: { $in: user.workspaceIds } })
      .sort({ createdAt: 1 })
      .exec();

    const token = signAuthToken({
      sub: user._id.toString(),
      email: user.email,
      role: user.role,
      workspaceId: req.workspace!._id.toString(),
    });

    res.json({
      token,
      user: user.toJSON(),
      workspace: req.workspace!.toJSON(),
      workspaces: workspaces.map((w) => w.toJSON()),
    });
  })
);

router.patch(
  '/profile',
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const data = profileSchema.parse(req.body);
    const user = req.user!;
    if (data.name) user.name = data.name;
    if (data.title) user.title = data.title;
    if (data.preferences) {
      user.preferences = {
        ...user.preferences,
        ...data.preferences,
      };
    }
    await user.save();

    await recordActivity({
      workspaceId: req.workspace!._id,
      userId: user._id,
      userName: user.name,
      userEmail: user.email,
      action: 'settings.profile_updated',
      category: 'settings',
      description: 'Updated profile information and display preferences.',
    });

    res.json({ user: user.toJSON() });
  })
);

router.patch(
  '/password',
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const data = passwordSchema.parse(req.body);
    const user = await User.findById(req.user!._id).select('+passwordHash').exec();
    if (!user) throw new HttpError(404, 'Account not found.');

    const matches = await bcrypt.compare(data.currentPassword, user.passwordHash);
    if (!matches) {
      throw new HttpError(400, 'Current password is incorrect.');
    }

    user.passwordHash = await bcrypt.hash(data.newPassword, 12);
    await user.save();

    await recordActivity({
      workspaceId: req.workspace!._id,
      userId: user._id,
      userName: user.name,
      userEmail: user.email,
      action: 'security.password_changed',
      category: 'security',
      description: 'Account password was updated.',
    });

    res.json({ ok: true, message: 'Password updated successfully.' });
  })
);

router.post(
  '/workspaces',
  requireAuth,
  requireRoles('admin', 'developer'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const data = workspaceCreateSchema.parse(req.body);
    const user = req.user!;
    const baseSlug = slugify(data.name) || 'workspace';
    const existing = await Workspace.findOne({ slug: baseSlug }).lean();
    const slug = existing ? `${baseSlug}-${Date.now().toString(36).slice(-4)}` : baseSlug;

    const workspace = await Workspace.create({
      name: data.name,
      slug,
      description: data.description || '',
      defaultEnvironment: data.defaultEnvironment || 'production',
      ownerId: user._id,
    });

    user.workspaceIds.push(workspace._id);
    user.activeWorkspaceId = workspace._id;
    await user.save();

    await recordActivity({
      workspaceId: workspace._id,
      userId: user._id,
      userName: user.name,
      userEmail: user.email,
      action: 'workspace.created',
      category: 'settings',
      description: `Created workspace "${workspace.name}".`,
    });

    const workspaces = await Workspace.find({ _id: { $in: user.workspaceIds } }).sort({ createdAt: 1 });
    res.status(201).json({
      workspace: workspace.toJSON(),
      workspaces: workspaces.map((w) => w.toJSON()),
    });
  })
);

router.post(
  '/workspaces/:id/switch',
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const { id } = req.params;
    if (!isValidObjectId(id)) throw new HttpError(400, 'Invalid workspace ID.');
    const user = req.user!;
    if (!user.workspaceIds.some((wsId) => wsId.toString() === id)) {
      throw new HttpError(403, 'You do not have access to this workspace.');
    }
    const workspace = await Workspace.findById(id).exec();
    if (!workspace) throw new HttpError(404, 'Workspace not found.');

    user.activeWorkspaceId = workspace._id;
    await user.save();

    const token = signAuthToken({
      sub: user._id.toString(),
      email: user.email,
      role: user.role,
      workspaceId: workspace._id.toString(),
    });
    setAuthCookie(res, token);

    res.json({ token, workspace: workspace.toJSON() });
  })
);

router.patch(
  '/workspaces/current',
  requireAuth,
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const data = workspaceUpdateSchema.parse(req.body);
    const workspace = req.workspace!;
    if (data.name !== undefined) workspace.name = data.name;
    if (data.description !== undefined) workspace.description = data.description;
    if (data.defaultEnvironment !== undefined) workspace.defaultEnvironment = data.defaultEnvironment;
    if (data.retentionDays !== undefined) workspace.retentionDays = data.retentionDays;
    await workspace.save();

    await recordActivity({
      workspaceId: workspace._id,
      userId: req.user!._id,
      userName: req.user!.name,
      userEmail: req.user!.email,
      action: 'settings.workspace_updated',
      category: 'settings',
      description: `Updated workspace settings for "${workspace.name}".`,
    });

    res.json({ workspace: workspace.toJSON() });
  })
);

router.get(
  '/members',
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const members = await User.find({ workspaceIds: req.workspace!._id })
      .sort({ createdAt: 1 })
      .exec();
    res.json({ members: members.map((m) => m.toJSON()) });
  })
);

router.patch(
  '/members/:id/role',
  requireAuth,
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const { id } = req.params;
    if (!isValidObjectId(id)) throw new HttpError(400, 'Invalid member ID.');
    const data = roleUpdateSchema.parse(req.body);

    const member = await User.findOne({ _id: id, workspaceIds: req.workspace!._id }).exec();
    if (!member) throw new HttpError(404, 'Member not found in this workspace.');

    member.role = data.role;
    await member.save();

    await recordActivity({
      workspaceId: req.workspace!._id,
      userId: req.user!._id,
      userName: req.user!.name,
      userEmail: req.user!.email,
      action: 'security.role_updated',
      category: 'security',
      description: `Updated ${member.email} role to ${data.role}.`,
    });

    res.json({ member: member.toJSON() });
  })
);

export default router;
