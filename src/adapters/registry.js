// Site adapter registry. Each ATS gets one adapter file implementing:
//
//   {
//     id: "workday",
//     matches(location) -> boolean,
//     detectStep(document) -> string | null      // e.g. "myInformation", "myExperience"
//     fillStep(step, profile, report) -> Promise  // fills visible fields of the step
//     stepRoot(document) -> Element              // node the MutationObserver watches
//   }
//
// `report` collects results: report.ok(el,label) / report.miss(el,label,reason).
// main.js is adapter-agnostic, so adding Greenhouse/Lever/iCIMS later means:
// add src/adapters/<name>.js, register it, add its host to manifest matches.
(() => {
  const WA = (window.WA = window.WA || {});
  const adapters = [];
  WA.registerAdapter = (a) => adapters.push(a);
  WA.findAdapter = (loc = location) => adapters.find((a) => a.matches(loc)) || null;
})();
