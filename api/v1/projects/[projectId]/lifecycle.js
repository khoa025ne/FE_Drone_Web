import { isValidUuid, proxyStrongEtagGet } from '../../../_lib/strongEtagProxy.js'

export default async function handler(req, res) {
  const projectId = Array.isArray(req.query?.projectId) ? req.query.projectId[0] : req.query?.projectId
  if (!isValidUuid(projectId)) {
    res.statusCode = 400
    res.setHeader('Cache-Control', 'private, no-store, no-transform')
    res.end('Invalid projectId')
    return
  }
  await proxyStrongEtagGet(req, res, `/api/v1/projects/${projectId}/lifecycle`)
}
