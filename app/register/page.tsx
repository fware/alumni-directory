"use client";

import { useState, useEffect } from "react";
import { supabase } from "../../utils/supabase";
import AlumniInfoFields, {
  emptyAlumniInfo,
  FIRST_GRAD_YEAR,
  LAST_GRAD_YEAR,
} from "../AlumniInfoFields";

const LOGO_BUCKET = "business-logos";
const MAX_LOGO_BYTES = 2 * 1024 * 1024; // 2 MB, matches the bucket limit
const LOGO_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

// A listing this user already submitted (approved or pending)
type Business = {
  id: string;
  business_name: string;
  category: string;
  description: string | null;
  phone: string | null;
  email: string | null;
  website_url: string | null;
  info_url: string | null;
  logo_url: string | null;
  is_approved: boolean;
};

export default function RegisterBusiness() {
  const [businessName, setBusinessName] = useState("");
  const [category, setCategory] = useState("");
  const [description, setDescription] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [infoUrl, setInfoUrl] = useState("");
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [existingLogoUrl, setExistingLogoUrl] = useState<string | null>(null);

  const [myBusinesses, setMyBusinesses] = useState<Business[]>([]);
  // null = adding a new business; otherwise the id of the listing being edited
  const [editingId, setEditingId] = useState<string | null>(null);
  const editing = myBusinesses.find((b) => b.id === editingId) ?? null;

  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [alumniInfo, setAlumniInfo] = useState(emptyAlumniInfo);

  // Fill the form from an existing listing, or clear it for a new one
  function loadIntoForm(business: Business | null) {
    setEditingId(business?.id ?? null);
    setBusinessName(business?.business_name ?? "");
    setCategory(business?.category ?? "");
    setDescription(business?.description ?? "");
    setPhone(business?.phone ?? "");
    setEmail(business?.email ?? "");
    setWebsite(business?.website_url ?? "");
    setInfoUrl(business?.info_url ?? "");
    setExistingLogoUrl(business?.logo_url ?? null);
    setLogoFile(null);
    setLogoPreview(null);
    setMessage("");
  }

  // 1. Verify the user is logged in, then load any listings they already submitted
  useEffect(() => {
    async function checkUser() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        // Redirect back to login if they bypassed the login screen
        window.location.href = "/login";
        return;
      }
      setUserId(user.id);

      const { data: profile } = await supabase
        .from("profiles")
        .select("major, grad_year, show_on_card")
        .eq("user_id", user.id)
        .maybeSingle();
      if (profile) {
        setAlumniInfo({
          major: profile.major ?? "",
          gradYear: profile.grad_year?.toString() ?? "",
          showOnCard: profile.show_on_card,
        });
      }

      const { data, error } = await supabase
        .from("businesses")
        .select("*")
        .eq("user_id", user.id)
        .order("business_name", { ascending: true });

      if (error) {
        setMessage(`Error loading your listings: ${error.message}`);
      } else if (data && data.length > 0) {
        setMyBusinesses(data);
        loadIntoForm(data[0]);
      }
    }
    checkUser();
  }, []);

  // Free the preview's object URL when it is replaced or the page unmounts
  useEffect(() => {
    return () => {
      if (logoPreview) URL.revokeObjectURL(logoPreview);
    };
  }, [logoPreview]);

  const handleLogoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setMessage("");

    if (file && !LOGO_TYPES.includes(file.type)) {
      setMessage("Error: Thumbnail must be a JPG, PNG, WebP, or GIF image.");
      e.target.value = "";
      return;
    }
    if (file && file.size > MAX_LOGO_BYTES) {
      setMessage("Error: Thumbnail must be 2 MB or smaller.");
      e.target.value = "";
      return;
    }

    setLogoFile(file);
    setLogoPreview(file ? URL.createObjectURL(file) : null);
  };

  // 2. Handle the form submission
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setMessage("");

    if (!userId) {
      setMessage("Authentication error. Please log in again.");
      setLoading(false);
      return;
    }

    const year = alumniInfo.gradYear ? Number(alumniInfo.gradYear) : null;
    if (year !== null && !(Number.isInteger(year) && year >= FIRST_GRAD_YEAR && year <= LAST_GRAD_YEAR)) {
      setMessage(`Error: Graduation Year must be between ${FIRST_GRAD_YEAR} and ${LAST_GRAD_YEAR}.`);
      setLoading(false);
      return;
    }

    // The database accepts only ordinary web links here
    const trimmedInfoUrl = infoUrl.trim();
    if (trimmedInfoUrl && !/^https?:\/\//i.test(trimmedInfoUrl)) {
      setMessage("Error: Information Link must start with http:// or https://");
      setLoading(false);
      return;
    }

    // Save the alum's info (shared by all of their cards)
    const { error: profileError } = await supabase.from("profiles").upsert({
      user_id: userId,
      major: alumniInfo.major.trim() || null,
      grad_year: year,
      show_on_card: alumniInfo.showOnCard,
    });
    if (profileError) {
      setMessage(`Error saving your alumni info: ${profileError.message}`);
      setLoading(false);
      return;
    }

    // Upload the thumbnail first (into the user's own folder) so we can store its URL.
    // Without a new file, an edited listing keeps its current thumbnail.
    let logoUrl = existingLogoUrl;
    if (logoFile) {
      const ext = logoFile.name.split(".").pop()?.toLowerCase() || "jpg";
      const path = `${userId}/${crypto.randomUUID()}.${ext}`;
      const { error: uploadError } = await supabase.storage
        .from(LOGO_BUCKET)
        .upload(path, logoFile, { contentType: logoFile.type });

      if (uploadError) {
        setMessage(`Error uploading thumbnail: ${uploadError.message}`);
        setLoading(false);
        return;
      }
      logoUrl = supabase.storage.from(LOGO_BUCKET).getPublicUrl(path).data.publicUrl;
    }

    const fields = {
      business_name: businessName,
      category: category,
      description: description,
      phone: phone,
      email: email,
      website_url: website,
      info_url: trimmedInfoUrl || null,
      logo_url: logoUrl,
    };

    if (editing) {
      // Update the existing listing. Row-level security only lets owners update,
      // so zero rows back means the change was not allowed.
      const { data, error } = await supabase
        .from("businesses")
        .update(fields)
        .eq("id", editing.id)
        .select("id");

      if (error || !data || data.length === 0) {
        setMessage(`Error: ${error?.message ?? "Your listing could not be updated."}`);
        setLoading(false);
        return;
      }
      setMessage(
        editing.is_approved
          ? "Success! Your listing has been updated."
          : "Thank you for helping grow our alumni business network! A member of the HU Alumni Club DFW board will review your submission, and your business will appear in the directory once it is approved."
      );
    } else {
      // Insert a new listing into the Supabase table
      const { error } = await supabase.from("businesses").insert([
        { user_id: userId, ...fields },
      ]);

      if (error) {
        setMessage(`Error: ${error.message}`);
        setLoading(false);
        return;
      }
      setMessage("Thank you for helping grow our alumni business network! A member of the HU Alumni Club DFW board will review your submission, and your business will appear in the directory once it is approved.");
    }

    // Give the user time to read the success message, then redirect to the home page
    setTimeout(() => {
      window.location.href = "/";
    }, 8000);
  };

  return (
    <main className="min-h-screen bg-gray-50 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-2xl mx-auto bg-white rounded-xl shadow-sm border border-gray-100 p-8">
        <h1 className="text-3xl font-bold text-gray-900 mb-2">
          {editing ? "Update Your Business" : "Register Your Business"}
        </h1>
        <p className="text-gray-600 mb-8">
          {editing
            ? "Review your listing below and change anything that is out of date."
            : "Add your details to the Howard University Alumni Club directory so fellow members can find your services."}
        </p>

        {myBusinesses.length > 0 && (
          <div className="mb-8">
            <label htmlFor="listing" className="block text-sm font-medium text-gray-700 mb-1">
              Your listed businesses
            </label>
            <select
              id="listing"
              className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-600 text-gray-900 bg-white"
              value={editingId ?? "new"}
              onChange={(e) =>
                loadIntoForm(myBusinesses.find((b) => b.id === e.target.value) ?? null)
              }
            >
              {myBusinesses.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.business_name}
                  {b.is_approved ? "" : " (pending approval)"}
                </option>
              ))}
              <option value="new">+ Add another business</option>
            </select>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
            <p className="sm:col-span-2 text-sm text-gray-600 bg-blue-50 border border-blue-100 rounded-lg p-3">
              Contact details are optional. If you&apos;d rather not share a phone number or
              email address, leave them blank and use the Website URL and Information Link
              instead.
            </p>

            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Business Name *
              </label>
              <input
                type="text"
                required
                placeholder="HU You Know! Inc."
                className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-600 focus:border-blue-600 text-gray-900"
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="logo" className="block text-sm font-medium text-gray-700 mb-1">
                Thumbnail (headshot or company logo)
              </label>
              <div className="flex items-center gap-4">
                {logoPreview || existingLogoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- local blob preview
                  <img
                    src={logoPreview ?? existingLogoUrl ?? ""}
                    alt="Thumbnail preview"
                    className="w-16 h-16 flex-shrink-0 rounded-full object-cover border border-gray-200"
                  />
                ) : (
                  <div className="w-16 h-16 flex-shrink-0 rounded-full bg-gray-100 border border-dashed border-gray-300" />
                )}
                <input
                  // Remount (clearing the chosen file) when switching listings
                  key={editingId ?? "new"}
                  id="logo"
                  type="file"
                  accept={LOGO_TYPES.join(",")}
                  onChange={handleLogoChange}
                  className="block w-full text-sm text-gray-700 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:bg-blue-50 file:text-blue-700 file:font-semibold hover:file:bg-blue-100"
                />
              </div>
              <p className="text-xs text-gray-500 mt-1">
                Optional. Square images work best. JPG, PNG, WebP, or GIF up to 2 MB.
              </p>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Category *
              </label>
              <input
                type="text"
                required
                placeholder="Examples: Nursing, Marketing, Coach, Engineer, Law"
                className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-600 text-gray-900"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Brief Description
              </label>
              <textarea
                rows={3}
                placeholder="Describe your business."
                className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-600 text-gray-900"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Phone Number
              </label>
              <input
                type="tel"
                placeholder="(555) 123-4567"
                className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-600 text-gray-900"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Business Email
              </label>
              <input
                type="email"
                placeholder="contact@yourbusiness.com"
                className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-600 text-gray-900"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Website URL
              </label>
              <input
                type="url"
                placeholder="https://www.yourbusiness.com"
                className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-600 text-gray-900"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
              />
              <p className="text-xs text-gray-500 mt-1">
                Work for a company? You can list your employer&apos;s website here.
              </p>
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="info-url" className="block text-sm font-medium text-gray-700 mb-1">
                Information Link
              </label>
              <input
                id="info-url"
                type="url"
                placeholder="https://www.youtube.com/watch?v=..."
                className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-600 text-gray-900"
                value={infoUrl}
                onChange={(e) => setInfoUrl(e.target.value)}
              />
              <p className="text-xs text-gray-500 mt-1">
                Optional. A public link that shows what your business offers or what you do
                at your company, such as a YouTube video, social media post, article, or
                presentation.
              </p>
            </div>
          </div>

          <div className="pt-6 border-t border-gray-100">
            <h2 className="text-lg font-semibold text-gray-900 mb-1">Your Howard Info</h2>
            <p className="text-xs text-gray-500 mb-4">
              Optional. Applies to all of your listings.
            </p>
            <AlumniInfoFields value={alumniInfo} onChange={setAlumniInfo} />
          </div>

          {message && (
            <div className={`p-4 rounded-lg text-sm font-medium ${message.includes('Error') ? 'bg-red-50 text-red-700' : 'bg-green-50 text-green-700'}`}>
              {message}
            </div>
          )}

          <div className="pt-4 border-t border-gray-100">
            <button
              type="submit"
              disabled={loading || !userId}
              className="w-full bg-blue-600 text-white p-4 rounded-lg font-bold text-lg hover:bg-blue-700 transition disabled:opacity-50"
            >
              {loading ? "Saving..." : editing ? "Save Changes" : "Add to Directory"}
            </button>
          </div>
        </form>
      </div>
    </main>
  );
}
