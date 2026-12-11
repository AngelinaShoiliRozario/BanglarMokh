import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { privateStoreOn } from './common.js';
import { companyCheckRoutes } from './company-checks.js';
import { documentRoutes } from './documents.js';
import { privateFileRoutes } from './files.js';
import { referenceRoutes, publicReferenceRoutes } from './references.js';
import { requirementRoutes } from './requirements.js';
import { sharingRoutes } from './sharing.js';
import { staffRoutes } from './staff.js';
import { verificationRoutes } from './verification.js';

/**
 * Phases 6 and 7: private papers, ID checks, company checks, references and the staff screen.
 * Each part is added ONLY when its FEATURE_ switch is on. A switched-off part has no routes at all (they answer "not found").
 */
export const trustRoutes: FastifyPluginAsyncZod = async (app) => {
  const deps = app.deps;
  const features = deps.config.features;
  if (privateStoreOn(deps)) await app.register(privateFileRoutes, { prefix: '/private-files' });
  if (features.privateDocuments) {
    await app.register(documentRoutes);
    await app.register(sharingRoutes);
    await app.register(requirementRoutes);
  }
  if (features.verification) await app.register(verificationRoutes);
  if (features.companyChecks) await app.register(companyCheckRoutes);
  if (features.references) {
    await app.register(referenceRoutes);
    await app.register(publicReferenceRoutes, { prefix: '/public/references' });
  }
  // The checkers' screen serves both kinds of checks, so it exists when either one is on.
  if (features.verification || features.companyChecks) await app.register(staffRoutes, { prefix: '/staff' });
};
