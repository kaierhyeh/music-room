//go:build e2e

package e2e

import (
	"fmt"
	"math"
	"math/rand/v2"
	"net/http"
	"testing"
	"time"
)

// Bonus VI.2 — GET /events/nearby is what the simulated beacon polls: it must
// only report public, ongoing events that are really in range of the phone.
func TestBonus_BeaconReportsTheEventsInRange(t *testing.T) {
	host := newUser(t, "bhost")
	phone := newUser(t, "bphone")

	// A spot of its own in the ocean, so other events never get in the way.
	lat, lng := -40+rand.Float64()*10, -130+rand.Float64()*20
	const degreeOfLatitude = 111_195.0 // metres
	north := func(metres float64) float64 { return lat + metres/degreeOfLatitude }

	place := func(name string, metres float64, extra map[string]any) string {
		body := map[string]any{
			"name": name + " " + runID, "vote_latitude": north(metres), "vote_longitude": lng,
			"vote_radius_meters": 200,
		}
		for k, v := range extra {
			body[k] = v
		}
		return host.createEvent(body)
	}
	past := map[string]any{
		"license":       "time_and_location",
		"vote_start_at": rfc3339(time.Now().Add(-3 * time.Hour)),
		"vote_end_at":   rfc3339(time.Now().Add(-2 * time.Hour)),
	}

	far := place("far", 3000, nil)
	near := place("near", 600, nil)
	here := place("here", 50, nil)
	place("private", 10, map[string]any{"visibility": "private"})
	place("over", 10, past)

	at := func(latitude float64, radius string) []map[string]any {
		t.Helper()
		return phone.must(http.StatusOK, "GET",
			fmt.Sprintf("/events/nearby?lat=%f&lng=%f%s", latitude, lng, radius), nil).list(t)
	}
	expect := func(got []map[string]any, ids ...string) {
		t.Helper()
		if len(got) != len(ids) {
			t.Fatalf("want %d events, got %v", len(ids), got)
		}
		for i, id := range ids {
			if got[i]["id"] != id {
				t.Fatalf("event %d (closest first): want %s, got %v", i, id, got)
			}
		}
	}

	// The app polls with a 1 km radius.
	got := at(lat, "&radius=1000")
	expect(got, here, near)
	for i, want := range []struct {
		metres float64
		inZone bool
	}{{50, true}, {600, false}} {
		if d := got[i]["distance_meters"].(float64); math.Abs(d-want.metres) > 5 {
			t.Fatalf("distance: want about %.0f m, got %.0f m", want.metres, d)
		}
		if got[i]["in_vote_zone"] != want.inZone {
			t.Fatalf("in_vote_zone at %.0f m: want %v, got %v", want.metres, want.inZone, got[i]["in_vote_zone"])
		}
	}

	expect(at(lat, ""), here, near)                  // default radius: 2 km
	expect(at(lat, "&radius=5000"), here, near, far) // a wider range reaches further
	expect(at(north(3000), "&radius=1000"), far)     // the phone moved
	expect(at(north(20000), "&radius=1000"))         // out of range of everything

	phone.must(http.StatusBadRequest, "GET", "/events/nearby", nil)
	phone.must(http.StatusBadRequest, "GET", "/events/nearby?lat=91&lng=0", nil)
	anon(t).must(http.StatusUnauthorized, "GET", fmt.Sprintf("/events/nearby?lat=%f&lng=%f", lat, lng), nil)
}
