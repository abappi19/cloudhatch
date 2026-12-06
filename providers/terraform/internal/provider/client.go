package provider

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/aws/aws-sdk-go-v2/aws"
	v4 "github.com/aws/aws-sdk-go-v2/aws/signer/v4"
)

// client calls the cloudhatch API as the provider's credentials: an API token (Authorization: Bearer)
// or an access key, signing each request with SigV4 as the AWS SDKs do.
type client struct {
	endpoint, project string
	token             string
	keyID, secret     string
	wait              time.Duration // how long to wait for a resource's job to finish
	http              *http.Client
}

var errNotFound = errors.New("not found")

// call sends `body` as JSON and decodes the answer into a map; errNotFound for a 404.
func (c *client) call(ctx context.Context, method, path string, body any) (map[string]any, error) {
	var payload []byte
	if body != nil {
		var err error
		if payload, err = json.Marshal(body); err != nil {
			return nil, err
		}
	}
	req, err := http.NewRequestWithContext(ctx, method, strings.TrimRight(c.endpoint, "/")+path, bytes.NewReader(payload))
	if err != nil {
		return nil, err
	}
	if body != nil {
		req.Header.Set("content-type", "application/json")
	}
	req.Header.Set("user-agent", "terraform-provider-cloudhatch")
	if c.token != "" {
		req.Header.Set("authorization", "Bearer "+c.token)
	} else {
		sum := sha256.Sum256(payload)
		creds := aws.Credentials{AccessKeyID: c.keyID, SecretAccessKey: c.secret}
		// The region is the project, as the EC2 API reads it; the API checks any region and service.
		if err := v4.NewSigner().SignHTTP(ctx, creds, req, hex.EncodeToString(sum[:]), "cloudhatch", c.project, time.Now()); err != nil {
			return nil, err
		}
	}
	res, err := c.http.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	raw, _ := io.ReadAll(res.Body)
	if res.StatusCode == http.StatusNotFound {
		return nil, errNotFound
	}
	if res.StatusCode >= 300 {
		return nil, fmt.Errorf("%s %s: %s: %s", method, path, res.Status, strings.TrimSpace(string(raw)))
	}
	out := map[string]any{}
	if len(bytes.TrimSpace(raw)) > 0 && json.Unmarshal(raw, &out) != nil {
		out = map[string]any{} // a plain-text answer, such as "ok"
	}
	return out, nil
}

// States a job is still working through, and states it ended in failure, across the API's resources.
var (
	working = map[string]bool{"pending": true, "creating": true, "starting": true, "stopping": true, "resizing": true, "restoring": true, "updating": true, "attaching": true, "detaching": true, "associating": true, "disassociating": true, "provisioning": true, "rebooting": true, "deleting": true, "shutting-down": true}
	failed  = map[string]bool{"failed": true, "error": true}
	gone    = map[string]bool{"deleted": true, "terminated": true}
)

func status(item map[string]any) string {
	for _, key := range []string{"state", "status"} {
		if s, ok := item[key].(string); ok {
			return s
		}
	}
	return ""
}

// waitReady polls the item until its job has finished, and returns it as it is then.
func (c *client) waitReady(ctx context.Context, path string) (map[string]any, error) {
	ctx, cancel := context.WithTimeout(ctx, c.wait)
	defer cancel()
	for delay := 500 * time.Millisecond; ; delay = min(delay*2, 5*time.Second) {
		item, err := c.call(ctx, http.MethodGet, path, nil)
		if err != nil {
			return nil, err
		}
		s := status(item)
		if failed[s] {
			return nil, fmt.Errorf("%s ended %s: %v", path, s, firstOf(item, "error", "statusReason", "message"))
		}
		if !working[s] {
			return item, nil
		}
		select {
		case <-ctx.Done():
			return nil, fmt.Errorf("%s is still %s after %s", path, s, c.wait)
		case <-time.After(delay):
		}
	}
}

// waitGone polls the item until the API no longer has it, or says it is deleted or terminated.
func (c *client) waitGone(ctx context.Context, path string) error {
	ctx, cancel := context.WithTimeout(ctx, c.wait)
	defer cancel()
	for delay := 500 * time.Millisecond; ; delay = min(delay*2, 5*time.Second) {
		item, err := c.call(ctx, http.MethodGet, path, nil)
		if errors.Is(err, errNotFound) || (err == nil && gone[status(item)]) {
			return nil
		}
		if err != nil {
			return err
		}
		if failed[status(item)] {
			return fmt.Errorf("deleting %s failed: %v", path, firstOf(item, "error", "statusReason", "message"))
		}
		select {
		case <-ctx.Done():
			return fmt.Errorf("%s is still %s after %s", path, status(item), c.wait)
		case <-time.After(delay):
		}
	}
}

func firstOf(item map[string]any, keys ...string) any {
	for _, k := range keys {
		if v, ok := item[k]; ok && v != nil {
			return v
		}
	}
	return "no reason given"
}
