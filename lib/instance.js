// Reads which EC2 instance / Availability Zone is serving the request (IMDSv2).
// Shown in the page footer and response headers to prove load balancing works.
const os = require('os');

const info = { instanceId: os.hostname(), az: 'local', privateIp: '-' };

async function load() {
  const base = 'http://169.254.169.254/latest';
  try {
    const token = await fetch(`${base}/api/token`, {
      method: 'PUT',
      headers: { 'X-aws-ec2-metadata-token-ttl-seconds': '21600' },
      signal: AbortSignal.timeout(1000),
    }).then((r) => r.text());
    const get = (p) =>
      fetch(`${base}/meta-data/${p}`, {
        headers: { 'X-aws-ec2-metadata-token': token },
        signal: AbortSignal.timeout(1000),
      }).then((r) => (r.ok ? r.text() : '-'));
    info.instanceId = await get('instance-id');
    info.az = await get('placement/availability-zone');
    info.privateIp = await get('local-ipv4');
  } catch (_) {
    // not running on EC2 - keep defaults
  }
  return info;
}

module.exports = { info, load };
