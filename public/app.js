'use strict';
/* Legacy shim: any cached single-page shell lands on the dashboard.
   Real pages load /js/shared.js plus their own /js/<module>.js. */
(function () { location.replace('/dashboard'); })();
