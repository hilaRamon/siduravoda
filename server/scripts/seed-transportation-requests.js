/**
 * Add demo transportation requests to the development database.
 * Existing requests are left unchanged.
 *
 *   npm run seed:transportation-requests
 */
import dotenv from "dotenv";
import mongoose from "mongoose";
import TransportationRequest from "../models/TransportationRequest.js";
import TransportationSummary from "../models/TransportationSummary.js";
import Vehicle from "../models/Vehicle.js";
import { findVehicleByType } from "../lib/transportationSummary.js";
import { normalizeExternalRequest } from "../lib/transportationRequest.js";

dotenv.config();

const ALLOWED_DATABASES = ["dev-db", "production_test"];

function addDays(date, days) {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function leg(date, time, pickup, destination, notes = "") {
  return { date, time, pickup, destination, notes };
}

async function main() {
  if (process.env.NODE_ENV === "production" || process.env.RENDER) {
    throw new Error("Refusing to seed demo requests in production");
  }
  if (!process.env.MONGODB_URI) throw new Error("Missing MONGODB_URI");
  const database = decodeURIComponent(
    new URL(process.env.MONGODB_URI).pathname.replace(/^\//, ""),
  );
  if (!ALLOWED_DATABASES.includes(database)) {
    throw new Error(`Refusing to seed demo requests in database "${database}"`);
  }

  await mongoose.connect(process.env.MONGODB_URI);
  if (!ALLOWED_DATABASES.includes(mongoose.connection.name)) {
    throw new Error("Refusing to seed: unexpected connected database");
  }
  await TransportationRequest.init();

  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jerusalem",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const tomorrow = addDays(today, 1);

  const demos = [
    {
      status: "pending",
      requester_name: "דני כהן (הדגמה)",
      requester_phone: "050-0000001",
      purpose: "טיול שנתי לשכבה ז׳",
      contact_name: "רותי לוי",
      contact_phone: "052-0000001",
      trip_type: "חברתי",
      passengers: 100,
      vehicle_type: "midibus",
      outbound: leg(today, "07:30", "בית הספר", "ירושלים", "להביא מים וכובעים"),
      inbound: leg(today, "16:00", "ירושלים", "בית הספר", "איסוף בשער הצפוני"),
    },
    {
      status: "pending",
      requester_name: "מיכל אברהם (הדגמה)",
      requester_phone: "050-0000002",
      purpose: "יום עבודה במשק",
      trip_type: "עבודה",
      passengers: 12,
      vehicle_type: "minibus",
      outbound: leg(today, "08:00", "טצ", "משק הכהן"),
      inbound: leg(today, "14:00", "משק הכהן", "טצ"),
    },
    {
      status: "pending",
      requester_name: "יוסי מזרחי (הדגמה)",
      requester_phone: "050-0000003",
      purpose: "סמינר בגליל",
      contact_name: "אורי פרץ",
      contact_phone: "053-0000003",
      trip_type: "חברתי",
      passengers: 28,
      vehicle_type: "midibus",
      outbound: leg(today, "09:00", "בית הספר", "טבריה", "יש מקום למזוודות"),
      inbound: leg(tomorrow, "15:30", "טבריה", "בית הספר", "איסוף מלובי המלון"),
    },
    {
      status: "pending",
      requester_name: "נועה דוד (הדגמה)",
      requester_phone: "050-0000004",
      purpose: "הסעה לתחנת הרכבת",
      trip_type: "הלוך בלבד",
      passengers: 8,
      vehicle_type: "minibus",
      outbound: leg(tomorrow, "11:00", "בית הספר", "תחנת הרכבת"),
      inbound: null,
    },
    {
      status: "done",
      requester_name: "שרה ביטון (הדגמה)",
      requester_phone: "050-0000005",
      purpose: "ביקור במוזיאון",
      contact_name: "דוד חדד",
      contact_phone: "054-0000005",
      trip_type: "חברתי",
      passengers: 15,
      vehicle_type: "minibus",
      outbound: leg(today, "09:30", "בית הספר", "מוזיאון המדע", "כניסה מהחניון"),
      inbound: leg(today, "13:30", "מוזיאון המדע", "בית הספר"),
    },
    {
      status: "done",
      requester_name: "אבי שלום (הדגמה)",
      requester_phone: "050-0000006",
      purpose: "תחרות ספורט",
      trip_type: "חברתי",
      passengers: 45,
      vehicle_type: "midibus",
      outbound: leg(today, "10:00", "בית הספר", "אולם הספורט"),
      inbound: leg(today, "15:00", "אולם הספורט", "בית הספר"),
      invited_from: "הסעות הדגמה",
      rides: 2,
    },
    {
      status: "cancelled",
      requester_name: "ליאת גולן (הדגמה)",
      requester_phone: "050-0000007",
      purpose: "סיור שבוטל",
      trip_type: "עבודה",
      passengers: 10,
      vehicle_type: "minibus",
      outbound: leg(tomorrow, "08:30", "טצ", "כרמי רגבים"),
      inbound: null,
    },
  ];

  const vehicles = (await Vehicle.find({ is_transportation: true })).map((v) => v.toJSON());
  let added = 0;
  for (const [index, demo] of demos.entries()) {
    const { status, invited_from = "", rides = 1, ...data } = demo;
    const external_id = `demo-transportation-request-${index + 1}`;
    if (await TransportationRequest.exists({ external_id })) continue;

    const { values, error } = normalizeExternalRequest({ ...data, external_id });
    if (error) throw new Error(error);
    const vehicle = findVehicleByType(vehicles, values.vehicle_type);
    if (status === "done" && !vehicle) {
      throw new Error(`No transportation vehicle found for ${values.vehicle_type}`);
    }

    const now = new Date();
    const request = await TransportationRequest.create({
      ...values,
      status,
      completed_at: status === "done" ? now : null,
      cancelled_at: status === "cancelled" ? now : null,
    });
    if (status === "done") {
      try {
        await TransportationSummary.create(
          Array.from({ length: rides }, () => ({
            date: values.outbound.date,
            vehicle_id: vehicle.id,
            source: "request",
            request_id: String(request._id),
            assembly: values.outbound.pickup,
            destination: values.outbound.destination,
            departure_time: values.outbound.time,
            return_time: values.inbound?.time || null,
            domain: "חברתי",
            notes: values.outbound.notes,
            invited_from,
          })),
        );
      } catch (err) {
        await TransportationSummary.deleteMany({ request_id: String(request._id) });
        await TransportationRequest.deleteOne({ _id: request._id });
        throw err;
      }
    }
    added += 1;
  }
  console.log(`Added ${added} demo transportation requests to ${mongoose.connection.name}.`);
}

main()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
