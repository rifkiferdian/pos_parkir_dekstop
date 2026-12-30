package realtime

import (
	"context"
	"fmt"
	"net/http"
	"net/url"
	"time"

	"github.com/gorilla/websocket"
)

// Dial is an optional outbound connection. The caller owns Close and the read loop.
// Only one goroutine may write and one goroutine may read each connection.
func Dial(ctx context.Context, endpoint string, headers http.Header) (*websocket.Conn, error) {
	u, err := url.Parse(endpoint)
	if err != nil {
		return nil, err
	}
	if u.Scheme != "wss" && u.Scheme != "ws" {
		return nil, fmt.Errorf("gunakan URL ws:// atau wss://")
	}
	dialer := websocket.Dialer{HandshakeTimeout: 10 * time.Second, Proxy: http.ProxyFromEnvironment}
	conn, response, err := dialer.DialContext(ctx, endpoint, headers)
	if err != nil && response != nil {
		response.Body.Close()
	}
	return conn, err
}
