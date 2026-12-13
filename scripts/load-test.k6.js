import http from "k6/http";
import { check, sleep } from "k6";

export const options = {
  vus: 100,
  duration: "2m",
  thresholds: {
    "http_req_duration{endpoint:list}": ["p(95)<300"],
    "http_req_duration{endpoint:post_voucher}": ["p(95)<200"],
    http_req_failed: ["rate<0.01"],
  },
};

const BASE_URL = __ENV.API_BASE_URL || "http://127.0.0.1:3001";
const AUTH_TOKEN = __ENV.AUTH_TOKEN || "";

export default function () {
  const headers = {
    Authorization: `Bearer ${AUTH_TOKEN}`,
    "Content-Type": "application/json",
  };

  const listRes = http.get(`${BASE_URL}/api/v1/docs/Sales%20Invoice?limit=25`, {
    headers,
    tags: { endpoint: "list" },
  });
  check(listRes, { "list status 200": (r) => r.status === 200 });

  const postRes = http.post(
    `${BASE_URL}/api/v1/docs/Note`,
    JSON.stringify({ title: `Load test ${__VU}-${__ITER}`, data: {} }),
    { headers, tags: { endpoint: "post_voucher" } },
  );
  check(postRes, { "post status 201": (r) => r.status === 201 });

  sleep(0.2);
}
