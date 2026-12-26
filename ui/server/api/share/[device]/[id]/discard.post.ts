export default defineEventHandler((event) => shareProxy(event, sharePath(getRouterParam(event, 'device'), getRouterParam(event, 'id'), 'discard')))
