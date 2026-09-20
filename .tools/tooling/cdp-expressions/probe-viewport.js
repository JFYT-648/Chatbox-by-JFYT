(() => {
  return JSON.stringify(
    {
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      outerWidth: window.outerWidth,
      outerHeight: window.outerHeight,
      devicePixelRatio: window.devicePixelRatio,
      zoom: window.getComputedStyle(document.documentElement).zoom,
      smDown: window.matchMedia('(max-width: 599.95px)').matches,
      muiSmDown: window.matchMedia('(max-width: 599.95px)').matches,
      userAgent: navigator.userAgent,
    },
    null,
    2
  );
})()
