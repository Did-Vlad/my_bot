const s = require('./storage');
s.loadData();
console.log(
  s.listRequestsLastHours(24).length,
  s.listRequestsLastHours(2).length,
  s.listRequestsLastHours(100).length
);