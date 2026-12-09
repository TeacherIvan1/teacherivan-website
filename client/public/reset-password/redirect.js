const params = new URLSearchParams(location.search);
const token = params.get('token') || params.get('resetToken');
const target = new URL('/', location.origin);
if (token) target.searchParams.set('resetToken', token);
location.replace(target);
