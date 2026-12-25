import { requireDeviceName } from '../../../utils/device-name'

export default defineEventHandler((event) => shareProxy(event, `/api/outbox/recipients/${requireDeviceName(getRouterParam(event, 'device'))}`))
