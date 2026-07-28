/* LeadFlow curated targeting data — city presets + high-fit niches.
   No dependencies. Used by the Auto-scan engine so the user never has to
   type niches/cities manually. */
(function (global) {
  // Tier-1 = major metros, Tier-2 = large secondary cities.
  const CITIES = {
    'eu-t1': {
      label: 'Europe · Tier 1',
      cities: [
        'London, UK', 'Paris, France', 'Berlin, Germany', 'Madrid, Spain',
        'Barcelona, Spain', 'Rome, Italy', 'Milan, Italy', 'Amsterdam, Netherlands',
        'Munich, Germany', 'Hamburg, Germany', 'Lisbon, Portugal', 'Vienna, Austria',
        'Dublin, Ireland', 'Brussels, Belgium', 'Zurich, Switzerland',
        'Copenhagen, Denmark', 'Stockholm, Sweden', 'Warsaw, Poland',
        'Prague, Czechia', 'Athens, Greece',
      ],
    },
    'eu-t2': {
      label: 'Europe · Tier 2',
      cities: [
        'Porto, Portugal', 'Lyon, France', 'Marseille, France', 'Valencia, Spain',
        'Seville, Spain', 'Malaga, Spain', 'Naples, Italy', 'Turin, Italy',
        'Florence, Italy', 'Bologna, Italy', 'Rotterdam, Netherlands',
        'Cologne, Germany', 'Frankfurt, Germany', 'Stuttgart, Germany',
        'Cork, Ireland', 'Antwerp, Belgium', 'Gothenburg, Sweden',
        'Krakow, Poland', 'Gdansk, Poland', 'Thessaloniki, Greece',
      ],
    },
    'in-t1': {
      label: 'India · Tier 1',
      cities: [
        'Mumbai, India', 'Delhi, India', 'Bangalore, India', 'Hyderabad, India',
        'Chennai, India', 'Kolkata, India', 'Pune, India', 'Ahmedabad, India',
      ],
    },
    'in-t2': {
      label: 'India · Tier 2',
      cities: [
        'Jaipur, India', 'Lucknow, India', 'Surat, India', 'Nagpur, India',
        'Indore, India', 'Bhopal, India', 'Coimbatore, India', 'Kochi, India',
        'Chandigarh, India', 'Visakhapatnam, India', 'Vadodara, India',
        'Nashik, India', 'Rajkot, India', 'Mysuru, India',
        'Thiruvananthapuram, India', 'Guwahati, India',
      ],
    },
  };

  // Niches that most often (a) lack a website and (b) benefit from online
  // booking/enquiries — i.e. strong fits for a freelance web developer.
  // priority=true niches are used by the "Recommended" scan preset.
  const NICHES = [
    { name: 'dentist', priority: true },
    { name: 'beauty salon', priority: true },
    { name: 'hair salon', priority: true },
    { name: 'spa', priority: true },
    { name: 'gym', priority: true },
    { name: 'physiotherapist', priority: true },
    { name: 'dermatology clinic', priority: true },
    { name: 'yoga studio', priority: true },
    { name: 'nail salon', priority: true },
    { name: 'barber shop', priority: true },
    { name: 'restaurant', priority: true },
    { name: 'cafe', priority: true },
    { name: 'real estate agent', priority: true },
    { name: 'interior designer', priority: true },
    { name: 'photographer', priority: true },
    { name: 'wedding planner', priority: true },
    { name: 'pet grooming', priority: true },
    { name: 'veterinary clinic', priority: true },
    { name: 'tattoo studio', priority: true },
    { name: 'boutique clothing store', priority: true },
    { name: 'bakery', priority: false },
    { name: 'catering service', priority: false },
    { name: 'event planner', priority: false },
    { name: 'florist', priority: false },
    { name: 'plumber', priority: false },
    { name: 'electrician', priority: false },
    { name: 'landscaping service', priority: false },
    { name: 'cleaning service', priority: false },
    { name: 'auto repair shop', priority: false },
    { name: 'car detailing', priority: false },
    { name: 'driving school', priority: false },
    { name: 'tutoring center', priority: false },
    { name: 'law firm', priority: false },
    { name: 'accountant', priority: false },
    { name: 'chiropractor', priority: false },
    { name: 'optician', priority: false },
    { name: 'music school', priority: false },
    { name: 'travel agency', priority: false },
  ];

  function getCities(regionKey) {
    if (regionKey === 'all') {
      return Object.keys(CITIES).reduce((acc, k) => acc.concat(CITIES[k].cities), []);
    }
    return (CITIES[regionKey] && CITIES[regionKey].cities) || [];
  }

  function getNiches(setKey) {
    if (setKey === 'all') return NICHES.map((n) => n.name);
    return NICHES.filter((n) => n.priority).map((n) => n.name);
  }

  global.DATA = { CITIES, NICHES, getCities, getNiches };
})(window);
