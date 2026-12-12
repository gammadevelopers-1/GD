export type ZoneGroup = {
  label: string;
  zones: { id: string; name: string; search: string }[];
};

export const COMMON_ZONES: ZoneGroup[] = [
  {
    label: "Gulf",
    zones: [
      { id: "Asia/Dubai", name: "Dubai, Abu Dhabi", search: "uae emirates" },
      { id: "Asia/Riyadh", name: "Riyadh, Jeddah", search: "saudi arabia ksa" },
      { id: "Asia/Qatar", name: "Doha", search: "qatar" },
      { id: "Asia/Kuwait", name: "Kuwait City", search: "kuwait" },
      { id: "Asia/Bahrain", name: "Manama", search: "bahrain" },
      { id: "Asia/Muscat", name: "Muscat", search: "oman" },
    ],
  },
  {
    label: "Europe",
    zones: [
      {
        id: "Europe/London",
        name: "London",
        search: "uk england britain gmt bst",
      },
      { id: "Europe/Dublin", name: "Dublin", search: "ireland" },
      { id: "Europe/Lisbon", name: "Lisbon", search: "portugal" },
      { id: "Europe/Paris", name: "Paris", search: "france cet" },
      { id: "Europe/Berlin", name: "Berlin", search: "germany cet" },
      { id: "Europe/Amsterdam", name: "Amsterdam", search: "netherlands cet" },
      { id: "Europe/Madrid", name: "Madrid", search: "spain cet" },
      { id: "Europe/Rome", name: "Rome", search: "italy cet" },
      { id: "Europe/Stockholm", name: "Stockholm", search: "sweden cet" },
      { id: "Europe/Athens", name: "Athens", search: "greece eet" },
      { id: "Europe/Istanbul", name: "Istanbul", search: "turkey" },
    ],
  },
  {
    label: "USA and Canada",
    zones: [
      {
        id: "America/New_York",
        name: "Eastern, New York",
        search: "est edt miami boston",
      },
      {
        id: "America/Chicago",
        name: "Central, Chicago",
        search: "cst cdt texas dallas houston",
      },
      {
        id: "America/Denver",
        name: "Mountain, Denver",
        search: "mst mdt colorado",
      },
      { id: "America/Phoenix", name: "Arizona, Phoenix", search: "mst" },
      {
        id: "America/Los_Angeles",
        name: "Pacific, Los Angeles",
        search: "pst pdt california seattle san francisco",
      },
      { id: "America/Anchorage", name: "Alaska", search: "anchorage" },
      { id: "Pacific/Honolulu", name: "Hawaii", search: "honolulu" },
      { id: "America/Toronto", name: "Toronto", search: "canada est" },
      { id: "America/Vancouver", name: "Vancouver", search: "canada pst" },
    ],
  },
  {
    label: "South Asia",
    zones: [
      {
        id: "Asia/Karachi",
        name: "Karachi, Lahore",
        search: "pakistan islamabad pkt",
      },
      { id: "Asia/Kolkata", name: "Mumbai, Delhi", search: "india ist" },
    ],
  },
];

export function otherZones(current: string) {
  const common = new Set(
    COMMON_ZONES.flatMap((group) => group.zones.map((zone) => zone.id)),
  );
  const all = Intl.supportedValuesOf("timeZone");
  return [...new Set([current, ...all, "UTC"])].filter((id) => !common.has(id));
}
