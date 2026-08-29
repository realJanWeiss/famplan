package auth

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"fmt"
	"strconv"
	"strings"

	"golang.org/x/crypto/argon2"
)

// Argon2idPasswordHasher uses the recommended memory-hard password hashing
// algorithm. The PHC string includes the parameters and random salt so hashes
// remain self-describing if the defaults change later.
type Argon2idPasswordHasher struct {
	Memory      uint32
	Iterations  uint32
	Parallelism uint8
	SaltLength  uint32
	KeyLength   uint32
}

var DefaultArgon2idPasswordHasher = Argon2idPasswordHasher{
	Memory:      64 * 1024,
	Iterations:  3,
	Parallelism: 2,
	SaltLength:  16,
	KeyLength:   32,
}

func (h Argon2idPasswordHasher) Hash(password string) (string, error) {
	if password == "" {
		return "", fmt.Errorf("password must not be empty")
	}
	if h.Memory == 0 || h.Iterations == 0 || h.Parallelism == 0 || h.SaltLength == 0 || h.KeyLength == 0 {
		return "", fmt.Errorf("invalid Argon2id parameters")
	}

	salt := make([]byte, h.SaltLength)
	if _, err := rand.Read(salt); err != nil {
		return "", fmt.Errorf("generate password salt: %w", err)
	}
	key := argon2.IDKey([]byte(password), salt, h.Iterations, h.Memory, h.Parallelism, h.KeyLength)
	encode := base64.RawStdEncoding.EncodeToString
	return fmt.Sprintf("$argon2id$v=19$m=%d,t=%d,p=%d$%s$%s",
		h.Memory, h.Iterations, h.Parallelism, encode(salt), encode(key)), nil
}

func (h Argon2idPasswordHasher) Verify(password, encoded string) bool {
	if password == "" {
		return false
	}
	parts, ok := parseArgon2Hash(encoded)
	if !ok {
		return false
	}
	memory, iterations, parallelism, ok := parseArgon2Parameters(parts[3])
	if !ok {
		return false
	}
	salt, ok := decodeBase64(parts[4])
	if !ok || len(salt) == 0 {
		return false
	}
	expected, ok := decodeBase64(parts[5])
	if !ok || len(expected) == 0 {
		return false
	}
	actual := argon2.IDKey([]byte(password), salt, iterations, memory, parallelism, uint32(len(expected)))
	return subtle.ConstantTimeCompare(actual, expected) == 1
}

func parseArgon2Hash(encoded string) ([]string, bool) {
	parts := strings.Split(encoded, "$")
	if len(parts) != 6 {
		return nil, false
	}
	if parts[0] != "" || parts[1] != "argon2id" || parts[2] != "v=19" {
		return nil, false
	}
	return parts, true
}

func parseArgon2Parameters(encoded string) (uint32, uint32, uint8, bool) {
	params, ok := parseArgon2ParameterMap(encoded)
	if !ok {
		return 0, 0, 0, false
	}
	return argon2ParameterValues(params)
}

func parseArgon2ParameterMap(encoded string) (map[string]uint64, bool) {
	params := map[string]uint64{}
	for _, item := range strings.Split(encoded, ",") {
		pair := strings.SplitN(item, "=", 2)
		if len(pair) != 2 {
			return nil, false
		}
		if pair[0] == "" {
			return nil, false
		}
		value, err := strconv.ParseUint(pair[1], 10, 32)
		if err != nil {
			return nil, false
		}
		params[pair[0]] = value
	}
	return params, true
}

func argon2ParameterValues(params map[string]uint64) (uint32, uint32, uint8, bool) {
	memory, memoryOK := params["m"]
	iterations, iterationsOK := params["t"]
	parallelism, parallelismOK := params["p"]
	if !memoryOK {
		return 0, 0, 0, false
	}
	if !iterationsOK {
		return 0, 0, 0, false
	}
	if !parallelismOK {
		return 0, 0, 0, false
	}
	if memory == 0 {
		return 0, 0, 0, false
	}
	if iterations == 0 {
		return 0, 0, 0, false
	}
	if parallelism == 0 {
		return 0, 0, 0, false
	}
	if memory > 1024*1024 {
		return 0, 0, 0, false
	}
	if iterations > 100 {
		return 0, 0, 0, false
	}
	if parallelism > 32 {
		return 0, 0, 0, false
	}
	return uint32(memory), uint32(iterations), uint8(parallelism), true
}

func decodeBase64(value string) ([]byte, bool) {
	decoded, err := base64.RawStdEncoding.DecodeString(value)
	if err == nil {
		return decoded, true
	}
	decoded, err = base64.StdEncoding.DecodeString(value)
	return decoded, err == nil
}
