package config

import (
	"os"
	"path/filepath"
)

type Config struct{ DatabasePath string }

func Load() (Config, error) {
	if path := os.Getenv("PARKING_POS_DB"); path != "" {
		return Config{DatabasePath: path}, nil
	}
	dir, err := os.UserConfigDir()
	if err != nil {
		return Config{}, err
	}
	return Config{DatabasePath: filepath.Join(dir, "ParkingPOS", "parking.db")}, nil
}
