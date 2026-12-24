// ===================================================================
//  إعدادات موقع المحل
//  Store settings.
//  The Supabase "publishable" key below is meant to be public: the database's Row Level Security decides
//  what each account may read, and public.commit_ops checks every write. NEVER put a service_role or
//  secret key in this file or anywhere in this repository.
// ===================================================================
window.STORE_CONFIG = {
  storeName: 'Angels',
  tagline: "Women's Fashion & Dresses",
  currency: 'USD',          // prices, costs and reports are in dollars; customers pay in Syrian pounds

  supabase: {
    url: 'https://dmqiripxugieefpuaixx.supabase.co',
    key: 'sb_publishable_uwdpPRkD-QdzO-EcbjOGHQ_a5xidTOr'
  }
};
