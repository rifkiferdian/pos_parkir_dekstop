package httpclient

import (
	"net/http"
	"time"
)

func New() *http.Client { return &http.Client{Timeout: 15 * time.Second} }
