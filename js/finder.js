/* LeadFlow lead finder — Google Places API (New) via Maps JS SDK.
   Runs entirely in the browser. Requires the user's own Google Maps API key
   (Places API New + Maps JavaScript API enabled), restricted by HTTP referrer.

   NOTE: Google never returns business email addresses. This finder fills
   name / phone / website / address / category. Email stays blank and must be
   found from the business's own site or added manually. */
(function (global) {
  let _loadPromise = null;
  let _loadedKey = null;

  // Inject Google's dynamic library loader exactly once for a given key.
  function ensureMaps(apiKey) {
    if (!apiKey) return Promise.reject(new Error('No API key set. Add it in Settings.'));
    if (_loadPromise && _loadedKey === apiKey) return _loadPromise;
    if (_loadPromise && _loadedKey !== apiKey) {
      return Promise.reject(new Error('API key changed — reload the app to apply the new key.'));
    }
    _loadedKey = apiKey;
    _loadPromise = new Promise((resolve, reject) => {
      try {
        // Official inline bootstrap loader (enables google.maps.importLibrary).
        (g => {
          let h, a, k, p = 'The Google Maps JavaScript API', c = 'google', l = 'importLibrary',
            q = '__ib__', m = document, b = window;
          b = b[c] || (b[c] = {});
          const d = b.maps || (b.maps = {}), r = new Set(), e = new URLSearchParams(),
            u = () => h || (h = new Promise((f, n) => {
              a = m.createElement('script');
              e.set('libraries', [...r] + '');
              for (k in g) e.set(k.replace(/[A-Z]/g, t => '_' + t[0].toLowerCase()), g[k]);
              e.set('callback', c + '.maps.' + q);
              a.src = 'https://maps.' + c + 'apis.com/maps/api/js?' + e;
              d[q] = f;
              a.onerror = () => { h = null; n(new Error(p + ' could not load.')); };
              m.head.append(a);
            }));
          d[l] ? null : (d[l] = (f, ...n) => r.add(f) && u().then(() => d[l](f, ...n)));
        })({ key: apiKey, v: 'weekly' });

        resolve(global.google.maps.importLibrary('places'));
      } catch (err) {
        _loadPromise = null;
        reject(err);
      }
    });
    return _loadPromise;
  }

  function digitsOnly(s) { return String(s || '').replace(/[^\d]/g, ''); }

  // Map a Places `Place` object to a LeadFlow candidate lead.
  function toCandidate(place, keyword, location) {
    const name = (place.displayName && place.displayName.text) || place.displayName || '';
    const intl = place.internationalPhoneNumber || place.nationalPhoneNumber || '';
    const types = place.types || [];
    return {
      placeId: place.id || '',
      business: typeof name === 'string' ? name : '',
      niche: keyword || (types[0] || '').replace(/_/g, ' '),
      city: location || '',
      country: '',
      phone: digitsOnly(intl),
      email: '',
      website: place.websiteURI || '',
      linkedin_url: '',
      notes: place.formattedAddress || '',
      rating: place.rating != null ? place.rating : null,
      reviews: place.userRatingCount != null ? place.userRatingCount : null,
    };
  }

  /* Search businesses by keyword + location.
     opts = { keyword, location, apiKey, max } -> resolves to array of candidates. */
  async function search(opts) {
    const { keyword, location, apiKey } = opts || {};
    const max = Math.min(Math.max(parseInt(opts && opts.max, 10) || 20, 1), 20);
    if (!keyword) throw new Error('Enter a niche/keyword to search.');

    const placesLib = await ensureMaps(apiKey);
    const Place = placesLib.Place || (global.google.maps.places && global.google.maps.places.Place);
    if (!Place || !Place.searchByText) {
      throw new Error('Places API (New) is not enabled for this key. Enable "Places API (New)" in Google Cloud.');
    }

    const textQuery = location ? (keyword + ' in ' + location) : keyword;
    const request = {
      textQuery,
      fields: [
        'id', 'displayName', 'formattedAddress', 'nationalPhoneNumber',
        'internationalPhoneNumber', 'websiteURI', 'types', 'rating', 'userRatingCount',
      ],
      maxResultCount: max,
      language: 'en',
    };

    const { places } = await Place.searchByText(request);
    return (places || []).map((p) => toCandidate(p, keyword, location));
  }

  global.FINDER = { search, ensureMaps };
})(window);
