import {ownerSetup} from './owner-setup.mjs'
import {createAdminHandler} from '../access/admin.mjs'
import {createSessionClient,sessionAccountId} from '../mtproto/factory.mjs'
import {tools,callTool} from './tools.mjs'
import {mapError} from './errors.mjs'
import {nativeBlocks} from '../attachments/api.mjs'
const adminFetch=createAdminHandler(createSessionClient,sessionAccountId)
import {createMcpRouter} from './mcp-router.mjs'
const dispatch=createMcpRouter({tools,callTool,mapError,nativeBlocks})

// Keep the existing owner setup and Telegram admin routes ahead of MCP dispatch.
export function extendWorker(legacy) {
  return {...legacy, async fetch(request,env,ctx) {
    const setup=ownerSetup(request,env)
    if(setup)return setup
    const admin=await adminFetch(request,env,ctx)
    if(admin)return admin
    return dispatch(request,env,ctx,(req,e,c)=>legacy.fetch(req,e,c))
  }}
}
