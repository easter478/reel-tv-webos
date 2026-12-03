/* webOS JS service wrapper: starts the helper server and keeps the service alive while the TV app runs. */
'use strict';
var Service = require('webos-service');
var server = require('./server');
var service = new Service('com.reeltv.app.service');

// Without an activity webOS stops idle services after a few seconds, which would kill the phone page.
service.activityManager.create('keepAlive', function () {});

service.register('start', function (msg) {
  server.start(function (err, info) {
    if (err) msg.respond({ returnValue: false, errorText: String(err.message || err) });
    else msg.respond({ returnValue: true, port: info.port });
  });
});
