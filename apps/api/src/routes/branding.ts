import { type Branding, ColorScheme, LogoFile, PRESET_SCHEMES } from '@ballot/app';
import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi';
import type { AppEnv } from '../env';
import { requireSession } from '../http/require-session';
import { errorResponses, json } from '../http/schemas';

const WorkspaceParams = z.object({
  workspace: z.string().min(1).openapi({ description: 'Workspace id or slug.', example: 'ochs2010-alumni' }),
});

const PaletteSchema = z
  .object({ dark: z.string(), accent: z.string(), strong: z.string(), tint: z.string() })
  .openapi('Palette');

export const BrandingSchema = z
  .object({
    workspace_id: z.string(),
    workspace_name: z.string(),
    color_scheme: z.string().openapi({ example: 'graphite' }),
    palette: PaletteSchema,
    logo_path: z
      .string()
      .nullable()
      .openapi({ description: "The logo's path on the API, or null. Shown on voter pages, results and emails only." }),
  })
  .openapi('Branding');

export const presentBranding = (branding: Branding) => ({
  workspace_id: branding.workspaceId,
  workspace_name: branding.workspaceName,
  color_scheme: branding.colorScheme,
  palette: branding.palette,
  logo_path: branding.logoPath,
});

const brandingResponses = {
  200: json(BrandingSchema, 'The branding.'),
  401: errorResponses[401],
  403: errorResponses[403],
  404: errorResponses[404],
  422: errorResponses[422],
};

const getBranding = createRoute({
  method: 'get',
  path: '/workspaces/{workspace}/branding',
  tags: ['Branding'],
  summary: "A workspace's logo and colours. Public pages get them with their election.",
  security: [{ session: [] }],
  middleware: [requireSession] as const,
  request: { params: WorkspaceParams },
  responses: brandingResponses,
});

const listSchemes = createRoute({
  method: 'get',
  path: '/branding/color-schemes',
  tags: ['Branding'],
  summary: 'The preset colour schemes',
  responses: {
    200: json(
      z
        .object({
          items: z.array(z.object({ value: z.enum(PRESET_SCHEMES), label: z.string(), palette: PaletteSchema })),
        })
        .openapi('ColorSchemeList'),
      'Every preset.',
    ),
  },
});

const setScheme = createRoute({
  method: 'put',
  path: '/workspaces/{workspace}/branding/color-scheme',
  tags: ['Branding'],
  summary: 'Sets the colour scheme: a preset or a custom accent such as #0e9f6e',
  security: [{ session: [] }],
  middleware: [requireSession] as const,
  request: {
    params: WorkspaceParams,
    body: { content: { 'application/json': { schema: z.object({ color_scheme: z.string().max(20) }) } } },
  },
  responses: brandingResponses,
});

const setLogo = createRoute({
  method: 'put',
  path: '/workspaces/{workspace}/branding/logo',
  tags: ['Branding'],
  summary: 'Uploads the logo as the raw request body (PNG, JPEG, WebP or SVG, up to 1 MB)',
  security: [{ session: [] }],
  middleware: [requireSession] as const,
  request: {
    params: WorkspaceParams,
    body: {
      content: {
        'image/png': { schema: z.string().openapi({ format: 'binary' }) },
        'image/jpeg': { schema: z.string().openapi({ format: 'binary' }) },
        'image/webp': { schema: z.string().openapi({ format: 'binary' }) },
        'image/svg+xml': { schema: z.string().openapi({ format: 'binary' }) },
      },
    },
  },
  responses: brandingResponses,
});

const removeLogo = createRoute({
  method: 'delete',
  path: '/workspaces/{workspace}/branding/logo',
  tags: ['Branding'],
  summary: 'Removes the logo',
  security: [{ session: [] }],
  middleware: [requireSession] as const,
  request: { params: WorkspaceParams },
  responses: brandingResponses,
});

const getLogo = createRoute({
  method: 'get',
  path: '/public/workspaces/{workspace}/logo/{version}',
  tags: ['Branding'],
  summary: 'The logo image',
  request: { params: z.object({ workspace: z.string(), version: z.string() }) },
  responses: {
    200: { description: 'The image.', content: { 'image/*': { schema: z.string().openapi({ format: 'binary' }) } } },
    404: errorResponses[404],
  },
});

/** Logos are user files: never run as a page, and cached for good since each version has its own URL. */
const LOGO_HEADERS = {
  'Content-Disposition': 'inline; filename="logo"',
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
  'X-Content-Type-Options': 'nosniff',
  'Cache-Control': 'public, max-age=31536000, immutable',
};

export function registerBrandingRoutes(app: OpenAPIHono<AppEnv>) {
  app.openapi(getBranding, async (c) => {
    const branding = await c.var.services.getBranding.execute(c.var.auth.user, c.req.valid('param').workspace);

    return c.json(presentBranding(branding), 200);
  });

  app.openapi(listSchemes, (c) => c.json({ items: ColorScheme.presets() }, 200));

  app.openapi(setScheme, async (c) => {
    const branding = await c.var.services.setColorScheme.execute(
      c.var.auth.user,
      c.req.valid('param').workspace,
      c.req.valid('json').color_scheme,
    );

    return c.json(presentBranding(branding), 200);
  });

  app.openapi(setLogo, async (c) => {
    const branding = await c.var.services.setLogo.upload(
      c.var.auth.user,
      c.req.valid('param').workspace,
      await LogoFile.readBounded(c.req.raw.body),
      c.req.header('Content-Type') ?? '',
    );

    return c.json(presentBranding(branding), 200);
  });

  app.openapi(removeLogo, async (c) => {
    const branding = await c.var.services.setLogo.remove(c.var.auth.user, c.req.valid('param').workspace);

    return c.json(presentBranding(branding), 200);
  });

  app.openapi(getLogo, async (c) => {
    const { workspace, version } = c.req.valid('param');
    const logo = await c.var.services.getLogo.execute(workspace, version);

    return new Response(logo.body, { headers: { ...LOGO_HEADERS, 'Content-Type': logo.contentType } }) as never;
  });
}
