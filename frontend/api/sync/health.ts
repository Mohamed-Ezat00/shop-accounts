export default async function handler() {
  return Response.json({
    status: 'ok',
    serverTime: new Date().toISOString(),
  });
}
